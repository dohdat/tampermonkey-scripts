#NoEnv
#SingleInstance Off

priorWindow := WinExist("A")
CoordMode, Mouse, Screen
MouseGetPos, priorX, priorY
fixtureSettingsPath := A_Temp "\TypeClipboard-settings-tabs-" DllCall("GetCurrentProcessId") ".ini"
OnExit("CleanupSettingsTabsFixture")
Gui, Fixture:Add, Edit, w300
Gui, Fixture:Show,, Skills Settings Test
WinWaitActive, Skills Settings Test,, 2
SysGet, workArea, MonitorWorkArea
MouseMove, % workAreaLeft + (workAreaRight - workAreaLeft) // 4
    , % workAreaTop + (workAreaBottom - workAreaTop) // 4, 0
previousBatchLines := A_BatchLines
ShowCodexSkillPicker()
Assert(A_BatchLines == previousBatchLines, "opening restores the script's batch timing")
picker := CodexSkillPicker
Assert(picker.window, "picker opened")
Assert(picker.targetControl, "picker remembers a focused child control")
picker.settingsPath := fixtureSettingsPath
picker.skills := ["audit-schedule", "publish-scheduler", "unassigned"]
picker.sections := [{title: "Work", entries: []}, {title: "SkedPal", entries: ["audit-schedule", "publish-scheduler"]}]
picker.aliases := {}
picker.activeSection := 1
Loop, 12 {
    skill := "work-skill-" A_Index
    picker.skills.Push(skill)
    picker.sections[1].entries.Push(skill)
}
LayoutCodexSkillPickerTabs(picker)
RefreshCodexSkillView(picker)
WinGetPos, pickerX, pickerY,,, % "ahk_id " picker.window
view := OpenSettingsByClick(picker)
WinGetPos, settingsX, settingsY,,, % "ahk_id " view.window
Assert(settingsX = pickerX && settingsY = pickerY
    , "Settings opens at the picker position (" pickerX ", " pickerY "), got (" settingsX ", " settingsY ")")
Assert(view.window && view.activeSection = 1 && view.visible.Length() = 12, "opens the picker's active tab")
Assert(GetCodexSkillButtonLabel(view.tabButtons[2]) == "SkedPal", "SkedPal has a dedicated tab button")
GuiControlGet, initial, CodexSkillSettings:Pos, % view.list

GuiControl, CodexSkillSettings:, % view.search, work-skill-12
RefreshCodexSkillView(view)
ClickSettingsTab(view.tabButtons[2], 2)
Assert(view.visible.Length() = 2 && view.visible[1] == "audit-schedule", "SkedPal opens directly with its own skills")
Assert(ReadCodexSkillSearch(view) == "", "changing tabs clears the previous tab's search")
GuiControlGet, changed, CodexSkillSettings:Pos, % view.list
Assert(initialY = changedY && initialH = changedH, "switching to a shorter tab keeps the list and actions in place")
Assert(picker.activeSection = 1, "browsing settings preserves the picker's tab")

ClickSettingsTab(view.allTab, 0)
Assert(view.visible.Length() = 15 && FindCodexSkillIndex(view.visible, "unassigned"), "All skills includes unassigned skills")
Assert(!DllCall("IsWindowVisible", "Ptr", view.tabOptionsButton), "All skills has no tab options")
ClickSettingsTab(view.tabButtons[2], 2)
Assert(DllCall("IsWindowVisible", "Ptr", view.tabOptionsButton), "named tab has options")
MoveCodexSkillSettingsTab(2, 1)
Assert(view.activeSection = 1 && picker.activeSection = 2, "reordering follows each view's selected tab by name")
Assert(GetCodexSkillButtonLabel(view.tabButtons[1]) == "SkedPal", "settings tab order updated")
Assert(LoadCodexSkillSections(picker.settingsPath)[1].title == "SkedPal", "tab order persisted")

GuiControl, CodexSkillSettings:Choose, % view.list, 1
MoveCodexSkillEntry(1)
Assert(view.visible[1] == "publish-scheduler" && GetSelectedCodexSkillEntry(view) == "audit-schedule"
    , "moving a skill preserves selection within its tab")
sections := CopyCodexSkillSections(picker.sections)
index := sections.Push({title: "Empty tab", entries: []})
Assert(SaveCodexSkillSections(sections, "", -1, index), "save an empty tab")
Assert(view.activeSection = index && !view.visible.Length(), "new tab is immediately selectable")
Assert(DllCall("IsWindowEnabled", "Ptr", view.addDividerButton), "an empty tab can add its first divider")
RemoveCodexSkillSection(index)
Assert(view.activeSection = 2 && picker.sections.Length() = 2, "removing a tab selects its neighbor")

CloseCodexSkillSettings()
Assert(!picker.settings && picker.activeSection = 2, "closing Settings returns to the picker")
AssertPickerPosition(picker, pickerX, pickerY)

WinGetPos,,, pickerWidth, pickerHeight, % "ahk_id " picker.window
pickerX := workAreaRight - pickerWidth
pickerY := workAreaBottom - pickerHeight
WinMove, % "ahk_id " picker.window,, %pickerX%, %pickerY%
view := OpenSettingsByClick(picker)
WinGetPos, settingsX, settingsY, settingsWidth, settingsHeight, % "ahk_id " view.window
Assert(settingsX = Min(pickerX, workAreaRight - settingsWidth)
    && settingsY = Min(pickerY, workAreaBottom - settingsHeight), "Settings shifts only enough to fit at the screen edge")
ClickSettingsControl(view.closeButton)
WinWaitActive, % "ahk_id " picker.window,, 2
Assert(!picker.settings && !ErrorLevel, "clicking Close restores the picker")
AssertPickerPosition(picker, pickerX, pickerY)

Assert(CloseCodexSkillPicker(), "picker returns to the original fixture")
Gui, Fixture:Destroy
Gui, Fixture:+HwndfocuslessTarget
Gui, Fixture:Show, w300 h80, Skills Window Without Focused Control
WinWaitActive, ahk_id %focuslessTarget%,, 2
Assert(!ErrorLevel, "window without a focusable child is active")
try {
    ShowCodexSkillPicker()
} catch error {
    Assert(false, "opening without a focused child threw in " error.What)
}
Assert(CodexSkillPicker.target = focuslessTarget && !CodexSkillPicker.targetControl
    && WinActive("ahk_id " CodexSkillPicker.window), "picker opens without a focused child control")
Assert(CloseCodexSkillPicker() && WinActive("ahk_id " focuslessTarget), "closing restores the top-level window")

FileAppend, Settings tab tests passed.`n, *
ExitApp, 0

OpenSettingsByClick(picker) {
    ClickSettingsControl(picker.settingsButton)
    WinWaitActive, Codex Skills Settings,, 2
    Assert(picker.settings.window && !ErrorLevel, "clicking Settings opens the settings window")
    return picker.settings
}

AssertPickerPosition(picker, expectedX, expectedY) {
    WinGetPos, x, y,,, % "ahk_id " picker.window
    Assert(x = expectedX && y = expectedY
        , "closing Settings restores the picker to (" expectedX ", " expectedY "), got (" x ", " y ")")
}

ClickSettingsTab(control, index) {
    global CodexSkillPicker
    ClickSettingsControl(control)
    Loop, 40 {
        if (CodexSkillPicker.settings.activeSection = index)
            return
        Sleep, 25
    }
    Assert(false, "click selected tab " index)
}

ClickSettingsControl(control) {
    WinGetPos, left, top, width, height, ahk_id %control%
    x := left + width // 2
    y := top + height // 2
    Click, %x%, %y%
}

CleanupSettingsTabsFixture(exitReason, exitCode) {
    global priorWindow, priorX, priorY, fixtureSettingsPath
    DestroyCodexSkillPicker()
    Gui, Fixture:Destroy
    CoordMode, Mouse, Screen
    MouseMove, %priorX%, %priorY%, 0
    if (WinExist("ahk_id " priorWindow))
        WinActivate, ahk_id %priorWindow%
    FileDelete, %fixtureSettingsPath%
}

Assert(passed, message) {
    if (!passed) {
        FileAppend, % "Failed " message "`n", **
        ExitApp, 1
    }
}

#Include %A_ScriptDir%\..\TypeClipboard.ahk
