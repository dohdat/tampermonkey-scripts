#NoEnv
#SingleInstance Off

priorWindow := WinExist("A")
CoordMode, Mouse, Screen
MouseGetPos, priorX, priorY
Gui, Fixture:Add, Edit, w300
Gui, Fixture:Show,, Skills Settings Test
WinWaitActive, Skills Settings Test,, 2
ShowCodexSkillPicker()
picker := CodexSkillPicker
Assert(picker.window, "picker opened")
picker.settingsPath := A_Temp "\TypeClipboard-settings-tabs-" DllCall("GetCurrentProcessId") ".ini"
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
ShowCodexSkillSettings()
view := picker.settings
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
DestroyCodexSkillPicker()
Gui, Fixture:Destroy
MouseMove, %priorX%, %priorY%, 0
if (WinExist("ahk_id " priorWindow))
    WinActivate, ahk_id %priorWindow%
FileDelete, % picker.settingsPath
FileAppend, Settings tab tests passed.`n, *
ExitApp, 0

ClickSettingsTab(control, index) {
    global CodexSkillPicker
    WinGetPos, left, top, width, height, ahk_id %control%
    x := left + width // 2
    y := top + height // 2
    Click, %x%, %y%
    Loop, 40 {
        if (CodexSkillPicker.settings.activeSection = index)
            return
        Sleep, 25
    }
    Assert(false, "click selected tab " index)
}

Assert(passed, message) {
    if (!passed) {
        FileAppend, % "Failed " message "`n", **
        ExitApp, 1
    }
}

#Include %A_ScriptDir%\..\TypeClipboard.ahk
