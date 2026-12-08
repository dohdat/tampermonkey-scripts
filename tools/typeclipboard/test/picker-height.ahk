#NoEnv
#SingleInstance Off

Gui, CodexSkillPicker:+ToolWindow -Caption +Border +Hwndwindow
Gui, CodexSkillPicker:Add, ListBox, x6 y34 w276 h23 +0x150 AltSubmit hwndlist
view := {gui: "CodexSkillPicker", window: window, list: list, clientWidth: 288, listTop: 34, visible: []}

CheckPickerRows(view, 0, 1)
CheckPickerRows(view, 7, 7)
CheckPickerRows(view, 12, 12)
CheckPickerRows(view, 20, 12)
CheckPickerRows(view, 3, 3)
CheckPickerResizePosition(view)

FileAppend, Picker height tests passed.`n, *
ExitApp, 0

CheckPickerRows(view, entryCount, expectedRows) {
    view.visible := []
    Loop, %entryCount%
        view.visible.Push("skill-" A_Index)

    ResizeCodexSkillView(view)
    GuiControlGet, bounds, CodexSkillPicker:Pos, % view.list
    ; Windows rounds the requested logical height to physical pixels before it is read back.
    if (Abs(boundsH - 23 * expectedRows) > 1) {
        FileAppend, % "Expected " expectedRows " visible rows for " entryCount " entries; height was " boundsH ".`n", **
        ExitApp, 1
    }
}

CheckPickerResizePosition(view) {
    SysGet, workArea, MonitorWorkArea
    window := view.window
    view.mouseX := (workAreaLeft + workAreaRight) // 2
    view.mouseY := workAreaBottom - Round(30 * A_ScreenDPI / 96)
    CheckPickerRows(view, 12, 12)
    view.shownSize := GetCodexSkillPickerSize(view)
    Gui, CodexSkillPicker:Show, % "Hide " view.shownSize
    position := GetCodexSkillPickerPosition(window, view.mouseX, view.mouseY)
    Gui, CodexSkillPicker:Show, % position " NA"
    view.shown := true

    WinGetPos, initialX, initialY,,, ahk_id %window%
    CheckPickerRows(view, 5, 5)
    WinGetPos, x, y,,, ahk_id %window%
    if (x != initialX || y != initialY) {
        FileAppend, % "Shrinking the picker moved it from (" initialX ", " initialY ") to (" x ", " y ").`n", **
        ExitApp, 1
    }

    ; Open the shorter list at the pointer, then grow it past the bottom edge.
    position := GetCodexSkillPickerPosition(window, view.mouseX, view.mouseY)
    Gui, CodexSkillPicker:Show, % position " NA"
    WinGetPos, initialX, initialY,,, ahk_id %window%
    CheckPickerRows(view, 12, 12)
    WinGetPos, x, y,, height, ahk_id %window%
    if (x != initialX || y != Min(initialY, workAreaBottom - height)) {
        FileAppend, % "Growing the picker moved it farther than needed to fit the monitor.`n", **
        ExitApp, 1
    }
}

#Include %A_ScriptDir%\..\TypeClipboard.ahk
