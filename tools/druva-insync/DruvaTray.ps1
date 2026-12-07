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

    [StructLayout(LayoutKind.Sequential)]
    private struct MouseInput {
        public int X, Y;
        public uint Data, Flags, Time;
        public UIntPtr ExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Input {
        public uint Type;
        public MouseInput Mouse;
    }

    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out Point point);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] private static extern int GetSystemMetrics(int index);
    [DllImport("user32.dll")] private static extern uint SendInput(uint count, Input[] inputs, int size);
    [DllImport("user32.dll")] private static extern IntPtr WindowFromPoint(Point point);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string className, string title);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] public static extern bool GetGUIThreadInfo(uint thread, ref ThreadInfo info);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr window, uint message, UIntPtr wParam, IntPtr lParam, uint flags, uint timeout, out UIntPtr result);
    [DllImport("user32.dll")] public static extern int GetMenuItemCount(IntPtr menu);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetMenuString(IntPtr menu, uint position, StringBuilder label, int size, uint flags);
    [DllImport("user32.dll")] public static extern uint GetMenuItemID(IntPtr menu, int position);
    [DllImport("user32.dll")] public static extern uint GetMenuState(IntPtr menu, uint position, uint flags);

    public static bool RightClickTrayIcon(Point point, uint trayProcessId) {
        uint processId;
        GetWindowThreadProcessId(WindowFromPoint(point), out processId);
        if (processId != trayProcessId) return false;

        // Queue the move and click together on the full multi-monitor desktop.
        long x = point.X - GetSystemMetrics(76);
        long y = point.Y - GetSystemMetrics(77);
        int width = GetSystemMetrics(78);
        int height = GetSystemMetrics(79);
        if (x < 0 || x >= width || y < 0 || y >= height) return false;

        Input[] events = new Input[3];
        events[0].Mouse = new MouseInput {
            X = (int)((x * 65536 + 32768) / width),
            Y = (int)((y * 65536 + 32768) / height),
            Flags = 0xC001 // Absolute move across the virtual desktop.
        };
        events[1].Mouse.Flags = 0x0008; // Right button down.
        events[2].Mouse.Flags = 0x0010; // Right button up.
        return SendInput((uint)events.Length, events, Marshal.SizeOf(typeof(Input))) == events.Length;
    }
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
    $window = [IntPtr]::Zero
    while (($window = [DruvaTray]::FindWindowEx([IntPtr]::Zero, $window, '#32768', $null)) -ne [IntPtr]::Zero) {
        if (![DruvaTray]::IsWindowVisible($window)) { continue }
        [uint32] $processId = 0
        $thread = [DruvaTray]::GetWindowThreadProcessId($window, [ref] $processId)
        $agent = Get-DruvaAgent $processId
        if (!$agent) { continue }

        $info = New-Object DruvaTray+ThreadInfo
        $info.Size = [Runtime.InteropServices.Marshal]::SizeOf($info)
        if (![DruvaTray]::GetGUIThreadInfo($thread, [ref] $info) -or $info.MenuOwner -eq [IntPtr]::Zero) { continue }
        [uint32] $ownerId = 0
        [DruvaTray]::GetWindowThreadProcessId($info.MenuOwner, [ref] $ownerId) | Out-Null
        if ($ownerId -eq $processId) {
            return [pscustomobject]@{ Popup = $window; Owner = $info.MenuOwner; Agent = $agent }
        }
    }
}

function Get-DruvaTrayIcon {
    $trayClasses = '^(Shell_TrayWnd|TopLevelWindowForOverflowXamlIsland|NotifyIconOverflowWindow)$'
    $icon = Get-TrayControl 'Druva inSync*' $trayClasses
    if (!$icon) {
        $overflow = Get-TrayControl 'Show Hidden Icons' '^Shell_TrayWnd$'
        if (!$overflow) { throw 'The Windows system tray is unavailable.' }
        $overflow.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
        $elapsed = [Diagnostics.Stopwatch]::StartNew()
        do {
            Start-Sleep -Milliseconds 100
            $icon = Get-TrayControl 'Druva inSync*' $trayClasses
        } until ($icon -or $elapsed.ElapsedMilliseconds -ge 1200)
    }
    if (!$icon) { throw 'The Druva inSync tray icon is unavailable.' }
    return $icon
}

function Use-DruvaMenu([string] $Label, [switch] $Invoke, [string] $ReadOnlyLabel) {
    $popup = Get-DruvaMenu
    $position = New-Object DruvaTray+Point
    $point = $null
    try {
        if (!$popup) {
            if (![DruvaTray]::GetCursorPos([ref] $position)) { throw 'The Windows desktop is unavailable.' }
            $icon = (Get-DruvaTrayIcon).Current
            $rect = $icon.BoundingRectangle
            if ($rect.IsEmpty) { throw 'The Druva inSync tray icon has no visible bounds.' }
            $point = New-Object DruvaTray+Point
            $point.X = [int] ($rect.X + $rect.Width / 2)
            $point.Y = [int] ($rect.Y + $rect.Height / 2)
            if (![DruvaTray]::RightClickTrayIcon($point, $icon.ProcessId)) {
                throw 'Could not open the Druva tray menu.'
            }
            $elapsed = [Diagnostics.Stopwatch]::StartNew()
            do {
                Start-Sleep -Milliseconds 100
                $popup = Get-DruvaMenu
            } until ($popup -or $elapsed.ElapsedMilliseconds -ge 1200)
        }
        if (!$popup) { throw 'Could not find the Druva tray menu.' }
        $menu = [IntPtr]::new([long] (Send-WindowMessage $popup.Popup $getMenuHandle))
        for ($i = 0; $i -lt [DruvaTray]::GetMenuItemCount($menu); $i++) {
            $text = [Text.StringBuilder]::new(128)
            [DruvaTray]::GetMenuString($menu, $i, $text, $text.Capacity, $menuByPosition) | Out-Null
            $itemLabel = $text.ToString().Replace('&', '')
            if (($itemLabel -ne $Label -and (!$ReadOnlyLabel -or $itemLabel -ne $ReadOnlyLabel)) -or
                ([DruvaTray]::GetMenuState($menu, $i, $menuByPosition) -band 3)) { continue }
            $command = [DruvaTray]::GetMenuItemID($menu, $i)
            if ($command -eq 0 -or $command -gt 65535) { throw 'Invalid Druva menu command.' }
            if ($Invoke -and $itemLabel -eq $Label) {
                [uint32] $ownerId = 0
                [DruvaTray]::GetWindowThreadProcessId($popup.Owner, [ref] $ownerId) | Out-Null
                if ($ownerId -ne $popup.Agent.Id) { throw 'The Druva tray menu owner changed.' }
                Send-WindowMessage $popup.Owner $invokeCommand $command | Out-Null
            }
            return [pscustomobject]@{
                Window = $popup.Owner.ToInt64(); ProcessId = $popup.Agent.Id
                Started = $popup.Agent.StartTime.ToFileTimeUtc(); Command = $command; Label = $itemLabel
            }
        }
    } finally {
        if ($popup -and [DruvaTray]::IsWindowVisible($popup.Popup)) {
            try { Send-WindowMessage $popup.Owner $cancelMenu | Out-Null }
            catch { Write-Verbose "Could not close the Druva tray menu: $_" }
        }
        $current = New-Object DruvaTray+Point
        if ($point -and [DruvaTray]::GetCursorPos([ref] $current) -and $current.X -eq $point.X -and $current.Y -eq $point.Y) {
            [DruvaTray]::SetCursorPos($position.X, $position.Y) | Out-Null
        }
    }
}
