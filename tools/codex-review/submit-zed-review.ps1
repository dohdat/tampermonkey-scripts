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
    [string] $DraftMarker
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class ReviewWindow {
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint processId);
    [DllImport("user32.dll")] public static extern uint GetClipboardSequenceNumber();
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

function Get-ZedSelectionHash {
    $sequence = [ReviewWindow]::GetClipboardSequenceNumber()
    # Collapse the verification selection in the same key sequence as the copy.
    [System.Windows.Forms.SendKeys]::SendWait('^(ac){RIGHT}')
    for ($attempt = 0; $attempt -lt 10; $attempt++) {
        if ([ReviewWindow]::GetForegroundWindow() -ne $window) { return }
        $currentSequence = [ReviewWindow]::GetClipboardSequenceNumber()
        if ($currentSequence -ne $sequence) {
            $script:reviewClipboardSequence = $currentSequence
            $text = [System.Windows.Forms.Clipboard]::GetText().Replace("`r`n", "`n").Replace("`r", "`n").TrimEnd()
            $bytes = [System.Text.Encoding]::UTF8.GetBytes($text)
            return [BitConverter]::ToString($sha256.ComputeHash($bytes)).Replace('-', '')
        }
        Start-Sleep -Milliseconds 25
    }
}

function Invoke-ZedSshWorkspaceHelper([string] $Mode, [string] $Payload) {
    $helper = Join-Path $PSScriptRoot 'zed-ssh-workspace.js'
    $result = & $NodeExecutable --disable-warning=ExperimentalWarning $helper $Mode $ZedExecutable $SshWorkspace $Payload
    if ($LASTEXITCODE -ne 0) { throw 'Unable to verify the Zed SSH workspace.' }
    return $result
}

function Open-ZedReviewDraft {
    & $ZedExecutable $AgentUrl | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Zed could not open the review draft.' }
}

if ($SshWorkspace) {
    if (!$NodeExecutable -or !$ZedExecutable -or !$PrepareCommand -or !$AgentUrl) { throw 'Missing remote Zed launch details.' }
    $SshWorkspace = Invoke-ZedSshWorkspaceHelper 'open' $PrepareCommand
    $window = Get-ZedForegroundWindow
    if ($window -eq [IntPtr]::Zero) {
        $window = Wait-ZedForegroundWindow
        if ($window -eq [IntPtr]::Zero -or (Invoke-ZedSshWorkspaceHelper 'active') -ne 'active') { return }
    }
    Write-Verbose "Zed SSH workspace ready: $SshWorkspace"
    Open-ZedReviewDraft
} else {
    $window = Wait-ZedForegroundWindow
}

if (!$DraftHash -or !$PromptHash -or $window -eq [IntPtr]::Zero) { return }

$originalClipboard = [System.Windows.Forms.Clipboard]::GetDataObject()
$sha256 = [System.Security.Cryptography.SHA256]::Create()
$reviewClipboardSequence = $null
$waitSeconds = if ($SshWorkspace) { 30 } else { 18 }
$deadline = [DateTime]::UtcNow.AddSeconds($waitSeconds)
$checkDeliveryAt = [DateTime]::UtcNow.AddSeconds(5)
$checkedDelivery = $false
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

        if ($SshWorkspace -and $DraftMarker -and !$verifiedDraft -and !$checkedDelivery -and
            [DateTime]::UtcNow -ge $checkDeliveryAt) {
            $checkedDelivery = $true
            if ((Invoke-ZedSshWorkspaceHelper 'draft-status' $DraftMarker) -eq 'missing' -and
                [ReviewWindow]::GetForegroundWindow() -eq $window) {
                Write-Verbose 'Retrying the unreceived Zed draft.'
                Open-ZedReviewDraft
            }
        }
        Start-Sleep -Milliseconds $retryDelayMs
    }
} finally {
    $sha256.Dispose()
    if ($null -ne $reviewClipboardSequence -and [ReviewWindow]::GetClipboardSequenceNumber() -eq $reviewClipboardSequence) {
        if ($null -eq $originalClipboard) {
            [System.Windows.Forms.Clipboard]::Clear()
        } else {
            [System.Windows.Forms.Clipboard]::SetDataObject($originalClipboard, $true, 3, 30)
        }
    }
}
