[CmdletBinding(SupportsShouldProcess)]
param(
    [ValidatePattern('^[0-9a-f]{64}$')] [string] $DraftHash,
    [ValidatePattern('^[0-9a-f]{64}$')] [string] $PromptHash,
    [ValidateSet('Enter', 'CtrlEnter')] [string] $SubmitShortcut = 'Enter',
    [string] $NodeExecutable,
    [string] $ZedExecutable,
    [ValidatePattern('^ssh://')] [string] $SshWorkspace,
    [string] $PrepareCommand,
    [ValidatePattern('^zed://agent(\?|$)')] [string] $AgentUrl,
    [string] $SavedSshProjectQuery,
    [long] $PickerWindowHandle,
    [ValidateSet('Enter', 'CtrlEnter')] [string] $ProjectPickerConfirm = 'Enter'
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class ReviewWindow {
    private delegate bool WindowCallback(IntPtr hwnd, IntPtr data);
    [DllImport("user32.dll")] private static extern bool EnumWindows(WindowCallback callback, IntPtr data);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern bool ShowWindowAsync(IntPtr hwnd, int command);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern bool AttachThreadInput(uint from, uint to, bool attach);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr hwnd, StringBuilder name, int size);
    [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint processId);
    [DllImport("user32.dll")] public static extern uint GetClipboardSequenceNumber();

    private static bool IsZedWindow(IntPtr hwnd) {
        var name = new StringBuilder(32);
        return GetClassName(hwnd, name, name.Capacity) > 0 && name.ToString() == "Zed::Window";
    }

    public static IntPtr FindZedWindow() {
        IntPtr found = IntPtr.Zero;
        EnumWindows((hwnd, data) => {
            if (!IsWindowVisible(hwnd) || !IsZedWindow(hwnd)) return true;
            found = hwnd;
            return false;
        }, IntPtr.Zero);
        return found;
    }

    public static void FocusZedWindow(IntPtr hwnd) {
        if (!IsZedWindow(hwnd)) throw new InvalidOperationException("The original Zed editor window is gone.");
        if (IsIconic(hwnd)) ShowWindowAsync(hwnd, 9);
        if (GetForegroundWindow() == hwnd || SetForegroundWindow(hwnd)) return;
        uint owner;
        uint foreground = GetWindowThreadProcessId(GetForegroundWindow(), out owner);
        uint current = GetCurrentThreadId();
        if (foreground == 0 || !AttachThreadInput(current, foreground, true)) return;
        try { SetForegroundWindow(hwnd); }
        finally { AttachThreadInput(current, foreground, false); }
    }
}
'@

function Get-ZedForegroundWindow {
    $window = [ReviewWindow]::GetForegroundWindow()
    [uint32] $owner = 0
    [void] [ReviewWindow]::GetWindowThreadProcessId($window, [ref] $owner)
    $process = Get-Process -Id $owner -ErrorAction SilentlyContinue
    if ($process.ProcessName -eq 'Zed') { return $window }
    return [IntPtr]::Zero
}

function Wait-ZedForegroundWindow {
    $focusDeadline = [DateTime]::UtcNow.AddSeconds(2)
    do {
        $candidate = Get-ZedForegroundWindow
        if ($candidate -ne [IntPtr]::Zero) { return $candidate }
        Start-Sleep -Milliseconds 100
    } while ([DateTime]::UtcNow -lt $focusDeadline)
    return [IntPtr]::Zero
}

function Restore-ZedWindowFocus([IntPtr] $TargetWindow) {
    [ReviewWindow]::FocusZedWindow($TargetWindow)
    $focusDeadline = [DateTime]::UtcNow.AddSeconds(2)
    while ([ReviewWindow]::GetForegroundWindow() -ne $TargetWindow) {
        if ([DateTime]::UtcNow -ge $focusDeadline) { throw 'The existing Zed editor did not take focus.' }
        Start-Sleep -Milliseconds 100
    }
    return $TargetWindow
}

function Get-ZedSelectionText {
    $sequence = [ReviewWindow]::GetClipboardSequenceNumber()
    # Collapse the verification selection in the same key sequence as the copy.
    [System.Windows.Forms.SendKeys]::SendWait('^(ac){RIGHT}')
    for ($attempt = 0; $attempt -lt 10; $attempt++) {
        if ([ReviewWindow]::GetForegroundWindow() -ne $window) { return }
        $currentSequence = [ReviewWindow]::GetClipboardSequenceNumber()
        if ($currentSequence -ne $sequence) {
            $script:reviewClipboardSequence = $currentSequence
            return [System.Windows.Forms.Clipboard]::GetText()
        }
        Start-Sleep -Milliseconds 25
    }
}

function Get-ZedSelectionHash {
    $text = Get-ZedSelectionText
    if ($null -eq $text) { return }
    $normalized = $text.Replace("`r`n", "`n").Replace("`r", "`n").TrimEnd()
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($normalized)
    return [BitConverter]::ToString($sha256.ComputeHash($bytes)).Replace('-', '')
}

function Restore-ZedReviewClipboard($OriginalClipboard) {
    if ($null -eq $script:reviewClipboardSequence -or
        [ReviewWindow]::GetClipboardSequenceNumber() -ne $script:reviewClipboardSequence) { return }
    if ($null -eq $OriginalClipboard) {
        [System.Windows.Forms.Clipboard]::Clear()
    } else {
        [System.Windows.Forms.Clipboard]::SetDataObject($OriginalClipboard, $true, 3, 30)
    }
}

function Confirm-ZedPickerQuery([string] $Query, [string] $Confirm) {
    if ([ReviewWindow]::GetForegroundWindow() -ne $window) { throw 'Zed lost focus while opening the remote project.' }
    [System.Windows.Forms.Clipboard]::SetText($Query)
    $script:reviewClipboardSequence = [ReviewWindow]::GetClipboardSequenceNumber()
    [System.Windows.Forms.SendKeys]::SendWait('^a^v')
    Start-Sleep -Milliseconds 300
    if ((Get-ZedSelectionText) -cne $Query -or [ReviewWindow]::GetForegroundWindow() -ne $window) {
        throw "Could not verify the Zed picker query '$Query'."
    }
    $keys = if ($Confirm -eq 'CtrlEnter') { '^{ENTER}' } else { '{ENTER}' }
    [System.Windows.Forms.SendKeys]::SendWait($keys)
}

if ($SavedSshProjectQuery) {
    $window = if ($PickerWindowHandle) { [IntPtr] $PickerWindowHandle } else { [ReviewWindow]::FindZedWindow() }
    $window = Restore-ZedWindowFocus $window
    $originalClipboard = [System.Windows.Forms.Clipboard]::GetDataObject()
    try {
        [System.Windows.Forms.SendKeys]::SendWait('^+p')
        Start-Sleep -Milliseconds 250
        Confirm-ZedPickerQuery 'projects: open remote' 'Enter'
        Start-Sleep -Milliseconds 350
        Confirm-ZedPickerQuery $SavedSshProjectQuery $ProjectPickerConfirm
    } finally {
        Restore-ZedReviewClipboard $originalClipboard
    }
    return
}

function Invoke-ZedSshWorkspaceHelper([string] $Mode, [string] $Payload) {
    $helper = Join-Path $PSScriptRoot 'zed-ssh-workspace.js'
    $result = & $NodeExecutable --disable-warning=ExperimentalWarning $helper $Mode $ZedExecutable $SshWorkspace $Payload $pickerWindow
    if ($LASTEXITCODE -ne 0) { throw 'Unable to verify the Zed SSH workspace.' }
    return $result
}

function Invoke-ZedReview {
    if ($SshWorkspace) {
        if (!$NodeExecutable -or !$ZedExecutable -or !$PrepareCommand -or !$AgentUrl) { throw 'Missing remote Zed launch details.' }
        $SshWorkspace = Invoke-ZedSshWorkspaceHelper 'open' $PrepareCommand
        $window = Get-ZedForegroundWindow
        if ($window -eq [IntPtr]::Zero -or (Invoke-ZedSshWorkspaceHelper 'active') -ne 'active') {
            $window = if ($pickerWindow) { Restore-ZedWindowFocus ([IntPtr] $pickerWindow) } else { Wait-ZedForegroundWindow }
            if ($window -eq [IntPtr]::Zero -or (Invoke-ZedSshWorkspaceHelper 'active') -ne 'active') {
                throw 'The requested Zed SSH workspace did not take focus.'
            }
        }
        Write-Verbose "Zed SSH workspace ready: $SshWorkspace"
        # Each agent URL creates a new thread. Wait for this draft even if Zed is slow to load it.
        & $ZedExecutable $AgentUrl | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'Zed could not open the review draft.' }
    } else {
        $window = Wait-ZedForegroundWindow
    }

    if (!$DraftHash -or !$PromptHash -or $window -eq [IntPtr]::Zero) { return }

    $originalClipboard = [System.Windows.Forms.Clipboard]::GetDataObject()
    $sha256 = [System.Security.Cryptography.SHA256]::Create()
    $script:reviewClipboardSequence = $null
    $waitSeconds = if ($SshWorkspace) { 30 } else { 18 }
    $deadline = [DateTime]::UtcNow.AddSeconds($waitSeconds)
    $verifiedDraft = $false
    $retryDelayMs = 100
    try {
        while ([DateTime]::UtcNow -lt $deadline) {
            if ([ReviewWindow]::GetForegroundWindow() -ne $window) {
                if (!$SshWorkspace) { return }
                Start-Sleep -Milliseconds $retryDelayMs
                continue
            }

            $selectionHash = Get-ZedSelectionHash
            if ($selectionHash -eq $DraftHash) {
                $verifiedDraft = $true
                if ([ReviewWindow]::GetForegroundWindow() -ne $window) { continue }
                # Delete the verified marker and its line break without selecting either.
                [System.Windows.Forms.SendKeys]::SendWait('^{END}^{BACKSPACE}{BACKSPACE}')
                $selectionHash = Get-ZedSelectionHash
            }

            if ($verifiedDraft -and $selectionHash -eq $PromptHash -and [ReviewWindow]::GetForegroundWindow() -eq $window) {
                if ($PSCmdlet.ShouldProcess('Verified Zed review draft', "Submit prompt with $SubmitShortcut")) {
                    $keys = if ($SubmitShortcut -eq 'CtrlEnter') { '^{ENTER}' } else { '{ENTER}' }
                    [System.Windows.Forms.SendKeys]::SendWait($keys)
                }
                return
            }

            Start-Sleep -Milliseconds $retryDelayMs
        }
    } finally {
        $sha256.Dispose()
        Restore-ZedReviewClipboard $originalClipboard
    }
}

if (!$SshWorkspace) { Invoke-ZedReview; return }

$pickerWindow = [ReviewWindow]::FindZedWindow().ToInt64()
# The pickers and clipboard are shared. Release the lock as soon as the draft is handed off.
$launchMutex = [Threading.Mutex]::new($false, 'Local\CodexReviewZedSshLaunch')
$ownsLaunchMutex = $false
try {
    try { $ownsLaunchMutex = $launchMutex.WaitOne([TimeSpan]::FromSeconds(30)) }
    catch [Threading.AbandonedMutexException] { $ownsLaunchMutex = $true }
    if (!$ownsLaunchMutex) { throw 'Another Zed review launch is still opening. Retry when it finishes.' }
    Invoke-ZedReview
} finally {
    if ($ownsLaunchMutex) { $launchMutex.ReleaseMutex() }
    $launchMutex.Dispose()
}
