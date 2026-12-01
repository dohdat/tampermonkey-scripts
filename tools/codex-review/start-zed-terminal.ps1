[CmdletBinding()]
param(
    [Parameter(Mandatory)] [ValidateSet('Run', 'CaptureWindow', 'OpenRemote', 'StartThread')] [string] $Action,
    [string] $NodeExecutable,
    [string] $Coordinator,
    [string] $PlanFile,
    [long] $WindowHandle,
    [ValidateRange(20, 24)] [int] $FunctionKey = 24,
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

    public static void StartTerminalThread(IntPtr hwnd, int functionKey) {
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
if ($Action -eq 'StartThread') {
    # Give Zed's file watchers time to reload the startup command and shortcut.
    Start-Sleep -Milliseconds 400
    [ZedTerminalWindow]::StartTerminalThread($window, $FunctionKey)
    return
}

Add-Type -AssemblyName System.Windows.Forms
function Assert-ZedFocus {
    if ([ZedTerminalWindow]::GetForegroundWindow() -ne $window -or ![ZedTerminalWindow]::IsZedWindow($window)) {
        throw "The original Zed window lost focus during $Action."
    }
}

function Activate-ZedWindow {
    [ZedTerminalWindow]::Activate($window)
    $focusDeadline = [DateTime]::UtcNow.AddSeconds(2)
    while ([ZedTerminalWindow]::GetForegroundWindow() -ne $window -and [DateTime]::UtcNow -lt $focusDeadline) {
        Start-Sleep -Milliseconds 100
    }
    Assert-ZedFocus
}

function Confirm-ZedQuery([string] $Query, [string] $Confirm) {
    Activate-ZedWindow
    [System.Windows.Forms.Clipboard]::SetText($Query)
    $script:reviewClipboardSequence = [ZedTerminalWindow]::GetClipboardSequenceNumber()
    [System.Windows.Forms.SendKeys]::SendWait('^a^v')
    Start-Sleep -Milliseconds 300
    Assert-ZedFocus
    $beforeCopy = [ZedTerminalWindow]::GetClipboardSequenceNumber()
    [System.Windows.Forms.SendKeys]::SendWait('^(ac){RIGHT}')
    for ($attempt = 0; $attempt -lt 10; $attempt++) {
        Assert-ZedFocus
        $sequence = [ZedTerminalWindow]::GetClipboardSequenceNumber()
        if ($sequence -ne $beforeCopy) {
            $script:reviewClipboardSequence = $sequence
            if ([System.Windows.Forms.Clipboard]::GetText() -ceq $Query) {
                $key = if ($Confirm -eq 'CtrlEnter') { '^{ENTER}' } else { '{ENTER}' }
                [System.Windows.Forms.SendKeys]::SendWait($key)
                return
            }
            break
        }
        Start-Sleep -Milliseconds 25
    }
    throw "Could not verify Zed's command or project picker query '$Query'."
}

Activate-ZedWindow
$originalClipboard = [System.Windows.Forms.Clipboard]::GetDataObject()
try {
    [System.Windows.Forms.SendKeys]::SendWait('^+p')
    Start-Sleep -Milliseconds 250
    Confirm-ZedQuery 'projects: open remote' 'Enter'
    Start-Sleep -Milliseconds 350
    Confirm-ZedQuery $ProjectQuery $ProjectConfirm
} finally {
    if ($null -ne $script:reviewClipboardSequence -and
        [ZedTerminalWindow]::GetClipboardSequenceNumber() -eq $script:reviewClipboardSequence) {
        if ($null -eq $originalClipboard) { [System.Windows.Forms.Clipboard]::Clear() }
        else { [System.Windows.Forms.Clipboard]::SetDataObject($originalClipboard, $true, 3, 30) }
    }
}
