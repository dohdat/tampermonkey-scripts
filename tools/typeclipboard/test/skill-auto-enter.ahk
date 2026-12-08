#NoEnv
#SingleInstance Off

if (A_Args[1] = "choose-auto-enter") {
    ; The native popup runs its own message loop in the main fixture process.
    WinWait, % "ahk_class #32768 ahk_pid " A_Args[2],, 2
    if (ErrorLevel)
        ExitApp, 1
    SendInput, a
    ExitApp, 0
}

priorWindow := WinExist("A")
CoordMode, Mouse, Screen
MouseGetPos, priorX, priorY
processId := DllCall("GetCurrentProcessId")
fixtureSettingsPath := A_Temp "\TypeClipboard-skill-auto-enter-" processId ".ini"
OnExit("CleanupAutoEnterFixture")
IniWrite, 1, %fixtureSettingsPath%, Picker, PressEnterAfterInsert
Gui, Fixture:Add, Edit, w300 r3 hwndfixtureEdit
Gui, Fixture:Show, Center, Code Composer Fixture
SysGet, workArea, MonitorWorkArea
MouseMove, % workAreaLeft + (workAreaRight - workAreaLeft) // 3
    , % workAreaTop + (workAreaBottom - workAreaTop) // 3, 0

picker := OpenFixturePicker()
Assert(!IsCodexSkillAutoEnterEnabled(picker, "review-fixture"), "legacy global Auto-enter leaves new skills off")
ToggleFixtureAutoEnter(picker, 1, true)
ShowCodexSkillSettings()
settings := picker.settings
Assert(settings.window, "Settings opens")
AssertAutoEnterIcon(settings, 1, true)
AssertAutoEnterIcon(settings, 2, false)
AssertAutoEnterIcon(settings, 3, false)
CloseCodexSkillSettings()
AssertAutoEnterIcon(picker, 1, true)
AssertAutoEnterIcon(picker, 2, false)

AssertInsertion(picker, 1, "review-fixture", true)
picker := OpenFixturePicker()
AssertInsertion(picker, 2, "draft-fixture", false)

picker := OpenFixturePicker()
AssertAutoEnterIcon(picker, 1, true)
AssertHoverRepaintsChangedRows(picker)
AssertAutoEnterTooltip(picker, processId)
ToggleFixtureAutoEnter(picker, 1, false)
AssertAutoEnterIcon(picker, 1, false)
AssertInsertion(picker, 1, "review-fixture", false)

FileAppend, Skill Auto-enter tests passed.`n, *
ExitApp, 0

OpenFixturePicker() {
    global CodexSkillPicker, fixtureSettingsPath
    ShowCodexSkillPicker()
    picker := CodexSkillPicker
    Assert(picker.window, "picker opens")
    picker.settingsPath := fixtureSettingsPath
    picker.autoEnter := LoadCodexSkillAutoEnter(fixtureSettingsPath)
    picker.skills := ["review-fixture", "draft-fixture"]
    picker.sections := [{title: "Work", entries: ["review-fixture", "draft-fixture"]}]
    AddCodexSkillDivider(picker.sections, 1, 2, "")
    picker.aliases := {}
    picker.activeSection := 1
    LayoutCodexSkillPickerTabs(picker)
    RefreshCodexSkillView(picker)
    return picker
}

ToggleFixtureAutoEnter(picker, row, enabled) {
    global processId
    skill := picker.visible[row]
    Run, % """" A_AhkPath """ /script /ErrorStdOut """ A_ScriptFullPath """ choose-auto-enter " processId
    ClickPickerRow(picker, row, "Right")
    Loop, 40 {
        if (IsCodexSkillAutoEnterEnabled(picker, skill) = enabled && !picker.interacting)
            break
        Sleep, 25
    }
    Assert(IsCodexSkillAutoEnterEnabled(picker, skill) = enabled, "right-click Auto-enter changes $" skill)
}

AssertAutoEnterIcon(view, row, visible) {
    ; These short fixture skill names leave the right side free for the indicator.
    list := view.list
    Sleep, 100
    WinGetPos,,, width,, ahk_id %list%
    dc := DllCall("GetDC", "Ptr", list, "Ptr")
    firstInk := width
    lastInk := -1
    scale := A_ScreenDPI / 96
    firstX := width - Round(78 * scale)
    firstY := Round(((row - 1) * 23 + 4) * scale)
    Loop, % Round(15 * scale) {
        y := firstY + A_Index - 1
        Loop, % Round(71 * scale) {
            x := firstX + A_Index - 1
            pixel := DllCall("gdi32\GetPixel", "Ptr", dc, "Int", x, "Int", y, "UInt")
            if (pixel != 0xFFFFFFFF && (pixel & 0xFF) >= 200) {
                firstInk := Min(firstInk, x)
                lastInk := Max(lastInk, x)
            }
        }
    }
    DllCall("ReleaseDC", "Ptr", list, "Ptr", dc)
    Assert((lastInk >= firstInk) = visible, view.gui " row " row " Auto-enter icon visibility")
    Assert(lastInk - firstInk + 1 <= Round(18 * scale), "Auto-enter fits within one icon")
}

AssertAutoEnterTooltip(picker, processId) {
    WinGetPos, x, y, width,, % "ahk_id " picker.list
    scale := A_ScreenDPI / 96
    x += width - Round(15 * scale)
    y += Round(11 * scale)
    tooltip := "ahk_class tooltips_class32 ahk_pid " processId
    MouseMove, %x%, %y%, 0
    WinWait, %tooltip%,, 2
    Assert(!ErrorLevel, "hovering the enabled skill displays a tooltip")
    y += Round(23 * scale)
    MouseMove, %x%, %y%, 0
    WinWaitClose, %tooltip%,, 2
    Assert(!ErrorLevel, "moving to a disabled skill dismisses the tooltip")
}

AssertHoverRepaintsChangedRows(picker) {
    Critical, On
    list := picker.list
    SetCodexSkillPickerHoverRow(picker, 0)
    DllCall("UpdateWindow", "Ptr", list)
    SetCodexSkillPickerHoverRow(picker, 1)
    AssertHoverPaintHeight(list, 1)
    DllCall("UpdateWindow", "Ptr", list)
    SetCodexSkillPickerHoverRow(picker, 2)
    AssertHoverPaintHeight(list, 2)
    DllCall("UpdateWindow", "Ptr", list)
    SetCodexSkillPickerHoverRow(picker, 0)
    AssertHoverPaintHeight(list, 1)
    Critical, Off
}

AssertHoverPaintHeight(list, rowCount) {
    VarSetCapacity(paintRect, 16, 0)
    DllCall("GetUpdateRect", "Ptr", list, "Ptr", &paintRect, "Int", 0)
    height := NumGet(paintRect, 12, "Int") - NumGet(paintRect, 4, "Int")
    rowHeight := DllCall("SendMessageW", "Ptr", list, "UInt", 0x1A1, "Ptr", 0, "Ptr", 0, "Ptr")  ; LB_GETITEMHEIGHT
    Assert(height = rowCount * rowHeight, "hover invalidates " rowCount " row(s), got " height " pixels")
}

ClickPickerRow(picker, row, button := "Left") {
    WinGetPos, x, y,,, % "ahk_id " picker.list
    x += 16
    y += Round((row - 0.5) * 23 * A_ScreenDPI / 96)
    Click, %x%, %y%, %button%
}

AssertInsertion(picker, row, skill, autoEnter) {
    global fixtureEdit
    GuiControl, Fixture:, %fixtureEdit%, % ""
    ClickPickerRow(picker, row)
    WinWaitActive, Code Composer Fixture,, 2
    Assert(!ErrorLevel, "insertion restores the composer")
    expected := "$" skill (autoEnter ? "`n" : "")
    Loop, 40 {
        GuiControlGet, inserted, Fixture:, %fixtureEdit%
        if (StrReplace(inserted, "`r") == expected)
            break
        Sleep, 25
    }
    ; Give any unintended Enter enough time to reach the composer.
    Sleep, 100
    GuiControlGet, inserted, Fixture:, %fixtureEdit%
    Assert(StrReplace(inserted, "`r") == expected, "composer receives $" skill (autoEnter ? " and Enter" : " for editing"))
}

Assert(passed, message) {
    if (!passed) {
        FileAppend, % "Failed " message "`n", **
        ExitApp, 1
    }
}

CleanupAutoEnterFixture(exitReason, exitCode) {
    global priorWindow, priorX, priorY, fixtureSettingsPath
    DestroyCodexSkillPicker()
    Gui, Fixture:Destroy
    CoordMode, Mouse, Screen
    MouseMove, %priorX%, %priorY%, 0
    if (WinExist("ahk_id " priorWindow))
        WinActivate, ahk_id %priorWindow%
    FileDelete, %fixtureSettingsPath%
}

#Include %A_ScriptDir%\..\TypeClipboard.ahk
