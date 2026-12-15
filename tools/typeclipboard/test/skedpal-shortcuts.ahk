#NoEnv
#SingleInstance Off

FileRead, source, %A_ScriptDir%\..\TypeClipboard.ahk
Assert(!ErrorLevel, "read the TypeClipboard script")
Assert(RegExMatch(source, "ms)^ToggleSkedPal\(\) \{\R(.*?)^\}", toggle), "find the SkedPal toggle")
Assert(RegExMatch(toggle1, "m)^\h*SendInput,\h*\^\+9\b"), "focus SkedPal in the combined Chrome window")
Assert(RegExMatch(toggle1, "m)^\h*SendInput,\h*\^\+8\b"), "focus the last ordinary tab in the combined window")
Assert(!RegExMatch(toggle1, "i)MonitorCount|ForMonitorLayout|SendInput,\h*\^\+[67]\b"), "avoid monitor-dependent and separate-window commands")

FileAppend, SkedPal shortcut tests passed.`n, *
ExitApp, 0

Assert(passed, description) {
    if (!passed) {
        FileAppend, % "Failed: " description "`n", **
        ExitApp, 1
    }
}
