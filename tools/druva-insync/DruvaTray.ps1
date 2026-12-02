Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class DruvaTray {
    [StructLayout(LayoutKind.Sequential)]
    public struct ThreadInfo {
        public int Size, Flags;
        public IntPtr Active, Focus, Capture, MenuOwner, MoveSize, Caret;
        public int Left, Top, Right, Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct Point { public int X, Y; }

    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out Point point);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
    [DllImport("user32.dll")] public static extern bool GetGUIThreadInfo(uint thread, ref ThreadInfo info);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr window, uint message, UIntPtr wParam, IntPtr lParam, uint flags, uint timeout, out UIntPtr result);
    [DllImport("user32.dll")] public static extern int GetMenuItemCount(IntPtr menu);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetMenuString(IntPtr menu, uint position, StringBuilder label, int size, uint flags);
    [DllImport("user32.dll")] public static extern uint GetMenuItemID(IntPtr menu, int position);
    [DllImport("user32.dll")] public static extern uint GetMenuState(IntPtr menu, uint position, uint flags);
}
'@

[DruvaTray]::SetProcessDPIAware() | Out-Null
$root = [System.Windows.Automation.AutomationElement]::RootElement
$children = [System.Windows.Automation.TreeScope]::Children
$descendants = [System.Windows.Automation.TreeScope]::Descendants
$all = [System.Windows.Automation.Condition]::TrueCondition
$agentPath = Join-Path $env:ProgramFiles 'Druva\inSync\'
$menuByPosition = 0x400
$getMenuHandle = 0x01E1
$cancelMenu = 0x001F
$invokeCommand = 0x0111

function Get-TrayControl([string] $Name, [string] $WindowClasses) {
    $root.FindAll($children, $all) |
        Where-Object { $_.Current.ClassName -match $WindowClasses } |
        ForEach-Object { $_.FindAll($descendants, $all) } |
        Where-Object { $_.Current.Name -like $Name -and !$_.Current.IsOffscreen } |
        Select-Object -First 1
}

function Send-WindowMessage([IntPtr] $Window, [uint32] $Message, [uint32] $Value = 0) {
    $result = [UIntPtr]::Zero
    if ([DruvaTray]::SendMessageTimeout($Window, $Message, [UIntPtr]::new($Value),
            [IntPtr]::Zero, 2, 1500, [ref] $result) -eq [IntPtr]::Zero) {
        throw "Druva did not respond to window message $Message."
    }
    return $result.ToUInt64()
}

function Get-DruvaAgent([int] $ProcessId) {
    $process = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
    if ($process.ProcessName -eq 'inSyncAgent' -and $process.Path -and
        $process.Path.StartsWith($agentPath, [StringComparison]::OrdinalIgnoreCase)) {
        return $process
    }
}

function Get-DruvaMenu {
    $root.FindAll($children, $all) |
        Where-Object { $_.Current.ClassName -eq '#32768' -and !$_.Current.IsOffscreen } |
        Where-Object { Get-DruvaAgent $_.Current.ProcessId } |
        Select-Object -First 1
}

function Use-DruvaMenu([string] $Label, [switch] $Invoke) {
    $trayClasses = '^(Shell_TrayWnd|TopLevelWindowForOverflowXamlIsland|NotifyIconOverflowWindow)$'
    $icon = Get-TrayControl 'Druva inSync*' $trayClasses
    if (!$icon) {
        $overflow = Get-TrayControl 'Show Hidden Icons' '^Shell_TrayWnd$'
        if (!$overflow) { throw 'The Windows system tray is unavailable.' }
        $overflow.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
        Start-Sleep -Milliseconds 400
        $icon = Get-TrayControl 'Druva inSync*' $trayClasses
    }
    if (!$icon) { throw 'The Druva inSync tray icon is unavailable.' }

    $position = New-Object DruvaTray+Point
    if (![DruvaTray]::GetCursorPos([ref] $position)) { throw 'The Windows desktop is unavailable.' }
    $rect = $icon.Current.BoundingRectangle
    $owner = [IntPtr]::Zero
    try {
        if (!(Get-DruvaMenu)) {
            if (![DruvaTray]::SetCursorPos([int] ($rect.X + $rect.Width / 2), [int] ($rect.Y + $rect.Height / 2))) {
                throw 'Could not open the Druva tray menu.'
            }
            [DruvaTray]::mouse_event(8, 0, 0, 0, [UIntPtr]::Zero)
            [DruvaTray]::mouse_event(16, 0, 0, 0, [UIntPtr]::Zero)
            Start-Sleep -Milliseconds 350
        }
        $popup = Get-DruvaMenu
        if (!$popup) { throw 'Could not find the Druva tray menu.' }
        $window = [IntPtr] $popup.Current.NativeWindowHandle
        [uint32] $processId = 0
        $thread = [DruvaTray]::GetWindowThreadProcessId($window, [ref] $processId)
        $info = New-Object DruvaTray+ThreadInfo
        $info.Size = [Runtime.InteropServices.Marshal]::SizeOf($info)
        if (![DruvaTray]::GetGUIThreadInfo($thread, [ref] $info) -or $info.MenuOwner -eq [IntPtr]::Zero) {
            throw 'Could not identify the Druva tray menu owner.'
        }
        $owner = $info.MenuOwner
        $menu = [IntPtr]::new([long] (Send-WindowMessage $window $getMenuHandle))
        for ($i = 0; $i -lt [DruvaTray]::GetMenuItemCount($menu); $i++) {
            $text = [Text.StringBuilder]::new(128)
            [DruvaTray]::GetMenuString($menu, $i, $text, $text.Capacity, $menuByPosition) | Out-Null
            if ($text.ToString().Replace('&', '') -ne $Label -or
                ([DruvaTray]::GetMenuState($menu, $i, $menuByPosition) -band 3)) { continue }
            $command = [DruvaTray]::GetMenuItemID($menu, $i)
            $agent = Get-DruvaAgent $processId
            if (!$agent -or $command -eq 0 -or $command -gt 65535) { throw 'Invalid Druva menu command.' }
            if ($Invoke) { Send-WindowMessage $owner $invokeCommand $command | Out-Null }
            return [pscustomobject]@{ Window = $owner.ToInt64(); ProcessId = $processId; Started = $agent.StartTime.ToFileTimeUtc(); Command = $command }
        }
    } finally {
        if ($owner -ne [IntPtr]::Zero) { Send-WindowMessage $owner $cancelMenu | Out-Null }
        [DruvaTray]::SetCursorPos($position.X, $position.Y) | Out-Null
    }
}
