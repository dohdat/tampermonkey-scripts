[CmdletBinding()]
param(
    [Parameter(Mandatory)] [ValidateSet('Run', 'CaptureWindow', 'OpenRemote', 'TriggerShortcut', 'SubmitReview')] [string] $Action,
    [string] $NodeExecutable,
    [string] $Coordinator,
    [string] $PlanFile,
    [long] $WindowHandle,
    [ValidateRange(20, 24)] [int] $FunctionKey = 24,
    [string] $ZedExecutable,
    [string] $ReviewDraftFile,
    [string] $ProjectQuery,
    [ValidateSet('Enter', 'CtrlEnter')] [string] $ProjectConfirm = 'Enter'
)

$ErrorActionPreference = 'Stop'

if ($Action -eq 'Run') {
    $mutex = [Threading.Mutex]::new($false, 'Local\CodexReviewZedLaunch')
    $ownsMutex = $false
    try {
        try { $ownsMutex = $mutex.WaitOne([TimeSpan]::FromSeconds(60)) }
        catch [Threading.AbandonedMutexException] { $ownsMutex = $true }
        if (!$ownsMutex) {
            [IO.File]::WriteAllText((Join-Path (Split-Path $PlanFile) 'launch-error.txt'), 'Another Zed review is still opening.')
            exit 1
        }
        & $NodeExecutable --disable-warning=ExperimentalWarning $Coordinator $PlanFile
        exit $LASTEXITCODE
    } finally {
        if ($ownsMutex) { $mutex.ReleaseMutex() }
        $mutex.Dispose()
    }
}

Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

public static class ZedTerminalWindow {
    private delegate bool WindowCallback(IntPtr hwnd, IntPtr data);
    [DllImport("user32.dll")] private static extern bool EnumWindows(WindowCallback callback, IntPtr data);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetClipboardSequenceNumber();
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern bool ShowWindowAsync(IntPtr hwnd, int command);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint processId);
    [DllImport("user32.dll")] private static extern bool AttachThreadInput(uint from, uint to, bool attach);
    [DllImport("user32.dll", SetLastError = true)] private static extern bool PostMessage(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] private static extern uint MapVirtualKey(uint code, uint type);
    [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr hwnd, StringBuilder name, int size);

    public static bool IsZedWindow(IntPtr hwnd) {
        var name = new StringBuilder(32);
        return GetClassName(hwnd, name, name.Capacity) > 0 && name.ToString() == "Zed::Window";
    }

    public static IntPtr FindWindow(uint[] processes) {
        IntPtr found = IntPtr.Zero;
        EnumWindows((hwnd, unused) => {
            uint owner;
            GetWindowThreadProcessId(hwnd, out owner);
            if (Array.IndexOf(processes, owner) < 0 || !IsWindowVisible(hwnd) || !IsZedWindow(hwnd)) return true;
            found = hwnd;
            return false;
        }, IntPtr.Zero);
        return found;
    }

    public static void Activate(IntPtr hwnd) {
        if (!IsZedWindow(hwnd)) throw new InvalidOperationException("The original Zed window closed.");
        if (IsIconic(hwnd)) ShowWindowAsync(hwnd, 9);
        if (GetForegroundWindow() == hwnd || SetForegroundWindow(hwnd)) return;
        uint owner;
        uint foreground = GetWindowThreadProcessId(GetForegroundWindow(), out owner);
        uint current = GetCurrentThreadId();
        if (foreground == 0 || !AttachThreadInput(current, foreground, true)) return;
        try { SetForegroundWindow(hwnd); }
        finally { AttachThreadInput(current, foreground, false); }
    }

    public static void SendFunctionKey(IntPtr hwnd, int functionKey) {
        if (!IsZedWindow(hwnd)) throw new InvalidOperationException("The original Zed window closed.");
        uint keyCode = (uint)(0x70 + functionKey - 1);
        uint keyDown = 1 | (MapVirtualKey(keyCode, 0) << 16);
        uint keyUp = keyDown | 0xC0000000u;
        if (!PostMessage(hwnd, 0x0100, new IntPtr(keyCode), new IntPtr(keyDown)) ||
            !PostMessage(hwnd, 0x0101, new IntPtr(keyCode), new IntPtr(keyUp))) {
            throw new Win32Exception(Marshal.GetLastWin32Error());
        }
    }
}
'@

if ($Action -eq 'CaptureWindow') {
    # The normal CLI controls the regular Zed process, not its isolated review instances.
    [uint32[]] $regularEditors = @(Get-CimInstance Win32_Process -Filter "Name = 'Zed.exe'" |
        Where-Object { $_.CommandLine -notmatch '(?i)--user-data-dir(\s|=)' } |
        ForEach-Object ProcessId)
    $window = [ZedTerminalWindow]::FindWindow($regularEditors)
    if ($window -eq [IntPtr]::Zero) { throw 'No regular Zed window is available.' }
    $window.ToInt64()
    return
}

$window = [IntPtr] $WindowHandle
function Assert-ZedFocus {
    if ([ZedTerminalWindow]::GetForegroundWindow() -ne $window -or ![ZedTerminalWindow]::IsZedWindow($window)) {
        throw "The original Zed window lost focus during $Action."
    }
}

function Activate-ZedWindow {
    $focusDeadline = [DateTime]::UtcNow.AddSeconds(2)
    while ([ZedTerminalWindow]::GetForegroundWindow() -ne $window -and [DateTime]::UtcNow -lt $focusDeadline) {
        [ZedTerminalWindow]::Activate($window)
        Start-Sleep -Milliseconds 100
    }
    Assert-ZedFocus
}

if ($Action -eq 'TriggerShortcut') {
    # Give Zed's file watchers time to reload the staged launch and shortcut.
    Start-Sleep -Milliseconds 400
    [ZedTerminalWindow]::SendFunctionKey($window, $FunctionKey)
    return
}

Add-Type -AssemblyName System.Windows.Forms
function Read-ZedSelection {
    Assert-ZedFocus
    $beforeCopy = [ZedTerminalWindow]::GetClipboardSequenceNumber()
    [System.Windows.Forms.SendKeys]::SendWait('^(ac){RIGHT}')
    for ($attempt = 0; $attempt -lt 10; $attempt++) {
        Assert-ZedFocus
        $sequence = [ZedTerminalWindow]::GetClipboardSequenceNumber()
        if ($sequence -ne $beforeCopy) {
            $script:reviewClipboardSequence = $sequence
            return [System.Windows.Forms.Clipboard]::GetText()
        }
        Start-Sleep -Milliseconds 25
    }
}

function Restore-ZedClipboard($OriginalClipboard) {
    if ($null -ne $script:reviewClipboardSequence -and
        [ZedTerminalWindow]::GetClipboardSequenceNumber() -eq $script:reviewClipboardSequence) {
        try {
            if ($null -eq $OriginalClipboard) { [System.Windows.Forms.Clipboard]::Clear() }
            else { [System.Windows.Forms.Clipboard]::SetDataObject($OriginalClipboard, $true, 12, 40) }
        } catch {
            Write-Warning 'Could not restore the original clipboard formats.'
        }
    }
}

function Confirm-ZedQuery([string] $Query, [string] $Confirm) {
    Activate-ZedWindow
    [System.Windows.Forms.Clipboard]::SetText($Query)
    $script:reviewClipboardSequence = [ZedTerminalWindow]::GetClipboardSequenceNumber()
    [System.Windows.Forms.SendKeys]::SendWait('^a^v')
    Start-Sleep -Milliseconds 300
    if ((Read-ZedSelection) -cne $Query) {
        throw "Could not verify Zed's command or project picker query '$Query'."
    }
    Assert-ZedFocus
    $key = if ($Confirm -eq 'CtrlEnter') { '^{ENTER}' } else { '{ENTER}' }
    [System.Windows.Forms.SendKeys]::SendWait($key)
}

function Read-ZedSelectionHash($Sha256) {
    $text = Read-ZedSelection
    if ($null -eq $text) { return }
    $normalized = $text.Replace("`r`n", "`n").Replace("`r", "`n").TrimEnd()
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($normalized)
    return [BitConverter]::ToString($Sha256.ComputeHash($bytes)).Replace('-', '')
}

function Submit-ZedReview {
    $draft = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($ReviewDraftFile))
    if ($draft.url -notmatch '^zed://agent\?prompt=' -or $draft.draftHash -notmatch '^[a-f0-9]{64}$' -or
        $draft.promptHash -notmatch '^[a-f0-9]{64}$') { throw 'Invalid Zed review draft.' }
    # A deep link always opens a thread. Dispatch it once, even if the composer is slow.
    & $ZedExecutable $draft.url | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Zed could not open the review draft.' }
    Activate-ZedWindow
    $sha256 = [System.Security.Cryptography.SHA256]::Create()
    try {
        $deadline = [DateTime]::UtcNow.AddSeconds(25)
        do {
            if ((Read-ZedSelectionHash $sha256) -eq $draft.draftHash) {
                Assert-ZedFocus
                [System.Windows.Forms.SendKeys]::SendWait('^{END}^{BACKSPACE}{BACKSPACE}')
                if ((Read-ZedSelectionHash $sha256) -ne $draft.promptHash) {
                    throw 'The review draft changed before it could be submitted.'
                }
                Assert-ZedFocus
                [ZedTerminalWindow]::SendFunctionKey($window, $FunctionKey)
                Start-Sleep -Milliseconds 250
                return
            }
            Start-Sleep -Milliseconds 100
        } while ([DateTime]::UtcNow -lt $deadline)
        throw 'Zed did not display the review draft.'
    } finally {
        $sha256.Dispose()
    }
}

function Save-ZedClipboard {
    $source = [System.Windows.Forms.Clipboard]::GetDataObject()
    if ($null -eq $source) { return }
    # Materialize the data before another application takes ownership of the clipboard.
    $snapshot = [System.Windows.Forms.DataObject]::new()
    foreach ($format in $source.GetFormats($false)) {
        try {
            $value = $source.GetData($format, $false)
            if ($null -ne $value) { $snapshot.SetData($format, $false, $value) }
        } catch {
            Write-Warning "Could not preserve clipboard format $format."
        }
    }
    return $snapshot
}

Activate-ZedWindow
$originalClipboard = Save-ZedClipboard
try {
    if ($Action -eq 'SubmitReview') {
        Submit-ZedReview
    } else {
        [System.Windows.Forms.SendKeys]::SendWait('^+p')
        Start-Sleep -Milliseconds 250
        Confirm-ZedQuery 'projects: open remote' 'Enter'
        Start-Sleep -Milliseconds 350
        Confirm-ZedQuery $ProjectQuery $ProjectConfirm
    }
} finally {
    Restore-ZedClipboard $originalClipboard
}
