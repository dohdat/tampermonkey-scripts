$ErrorActionPreference = 'Stop'
$reviewArgs = @{}
($env:CODEX_REVIEW_TEST_ARGS | ConvertFrom-Json).PSObject.Properties | ForEach-Object {
    $reviewArgs[$_.Name] = $_.Value
}

# Simulate a focused Zed window without sending keystrokes or touching the system clipboard.
Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;

public static class ReviewWindow {
    public static readonly Stopwatch LoadTime = new Stopwatch();
    public static int Opens;
    public static IntPtr GetForegroundWindow() { return new IntPtr(1); }
    public static IntPtr FindZedWindow() { return new IntPtr(1); }
    public static uint GetWindowThreadProcessId(IntPtr window, out uint owner) { owner = 1; return 1; }
    public static uint GetClipboardSequenceNumber() { return System.Windows.Forms.Clipboard.Sequence; }
}

namespace System.Windows.Forms {
    public static class Clipboard {
        public static uint Sequence;
        public static string Text;
        public static object GetDataObject() { return null; }
        public static string GetText() { return Text; }
        public static void Clear() { Text = null; }
    }

    public static class SendKeys {
        public static string Draft;
        public static int Submissions;
        public static void SendWait(string keys) {
            if (keys == "^(ac){RIGHT}" && ReviewWindow.LoadTime.ElapsedMilliseconds >= 6500) {
                Clipboard.Text = Draft;
                Clipboard.Sequence++;
            } else if (keys == "^{END}^{BACKSPACE}{BACKSPACE}") {
                Draft = Draft.Substring(0, Draft.LastIndexOf('\n'));
            } else if (keys == "{ENTER}" || keys == "^{ENTER}") {
                Submissions++;
            }
        }
    }
}
'@
Add-Type -AssemblyName System.Web

function Add-Type { }
function Get-Process { @{ ProcessName = 'Zed' } }
function Open-TestSshWorkspace {
    $global:LASTEXITCODE = 0
    if ($args[2] -eq 'active') { return 'active' }
    if ($args[2] -eq 'draft-status') { return 'missing' }
    return $reviewArgs.SshWorkspace
}
function Open-TestZedDraft {
    [ReviewWindow]::Opens++
    [ReviewWindow]::LoadTime.Start()
    $global:LASTEXITCODE = 0
}

[System.Windows.Forms.SendKeys]::Draft = [System.Web.HttpUtility]::ParseQueryString(([uri] $reviewArgs.AgentUrl).Query)['prompt']
$reviewArgs.NodeExecutable = 'Open-TestSshWorkspace'
$reviewArgs.ZedExecutable = 'Open-TestZedDraft'
& (Join-Path $PSScriptRoot 'submit-zed-review.ps1') @reviewArgs

if ([ReviewWindow]::Opens -ne 1 -or [System.Windows.Forms.SendKeys]::Submissions -ne 1) {
    throw "Expected one draft and one submission. Opened $([ReviewWindow]::Opens), submitted $([System.Windows.Forms.SendKeys]::Submissions)."
}
