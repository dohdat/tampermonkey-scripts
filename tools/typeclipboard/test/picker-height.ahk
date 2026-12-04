#NoEnv
#SingleInstance Off

Gui, CodexSkillPicker:Add, ListBox, w276 h23 +0x150 AltSubmit hwndlist
view := {gui: "CodexSkillPicker", list: list, visible: []}

CheckPickerRows(view, 0, 1)
CheckPickerRows(view, 7, 7)
CheckPickerRows(view, 12, 12)
CheckPickerRows(view, 20, 12)
CheckPickerRows(view, 3, 3)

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

#Include %A_ScriptDir%\..\TypeClipboard.ahk
