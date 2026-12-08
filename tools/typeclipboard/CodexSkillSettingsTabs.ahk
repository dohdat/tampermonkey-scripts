LayoutCodexSkillSettingsTabs(view, sections) {
    left := 12
    right := 416
    x := left
    y := 54
    view.buttons := [view.pressEnterButton, view.closeButton, view.allTab, view.addTab, view.tabOptionsButton]
    view.buttons.Push(view.actions*)
    LayoutCodexSkillTabs(view, sections, left, right, x, y)
    if (x + 133 > right) {  ; All skills, + Tab and their gap
        x := left
        y += 27
    }
    GuiControl, CodexSkillSettings:MoveDraw, % view.allTab, % "x" x " y" y
    GuiControl, CodexSkillSettings:MoveDraw, % view.addTab, % "x" (x + 73) " y" y
    GuiControl, CodexSkillSettings:Move, % view.search, % "y" (y + 32)
    GuiControl, CodexSkillSettings:Move, % view.tabOptionsButton, % "y" (y + 32)
    GuiControl, CodexSkillSettings:Move, % view.list, % "y" (y + 64)
    for _, button in view.actions
        GuiControl, CodexSkillSettings:Move, %button%, % "y" (y + 212)
    UpdateCodexSkillSettingsSearch(view)
    if (view.shown)
        Gui, CodexSkillSettings:Show, AutoSize NA
}

UpdateCodexSkillSettingsSearch(view) {
    visibility := view.activeSection ? "Show" : "Hide"
    GuiControl, CodexSkillSettings:%visibility%, % view.tabOptionsButton
    GuiControl, CodexSkillSettings:MoveDraw, % view.search, % view.activeSection ? "w286" : "w404"
    prompt := view.activeSection ? "Search this tab" : "Search all skills"
    DllCall("SendMessageW", "Ptr", view.search, "UInt", 0x1501, "Ptr", 0, "WStr", prompt)  ; EM_SETCUEBANNER
}

ShowCodexSkillTabOptions() {
    global CodexSkillPicker
    picker := CodexSkillPicker
    view := picker.settings
    index := view.activeSection
    if (!index)
        return

    WinGetPos, x, y,, height, % "ahk_id " view.tabOptionsButton
    ClearCodexSkillButtonHover(view)
    Menu, CodexSkillTabOptions, UseErrorLevel
    rename := Func("RenameCodexSkillTab").Bind(index)
    earlier := Func("MoveCodexSkillSettingsTab").Bind(index, index - 1)
    later := Func("MoveCodexSkillSettingsTab").Bind(index, index + 1)
    remove := Func("RemoveCodexSkillSection").Bind(index)
    Menu, CodexSkillTabOptions, Add, Rename tab..., % rename
    Menu, CodexSkillTabOptions, Add, Move tab left, % earlier
    Menu, CodexSkillTabOptions, Add, Move tab right, % later
    if (index = 1)
        Menu, CodexSkillTabOptions, Disable, Move tab left
    if (index = picker.sections.Length())
        Menu, CodexSkillTabOptions, Disable, Move tab right
    Menu, CodexSkillTabOptions, Add
    Menu, CodexSkillTabOptions, Add, Remove tab..., % remove
    CoordMode, Menu, Screen
    picker.interacting := true
    try {
        Menu, CodexSkillTabOptions, Show, %x%, % y + height
    } finally {
        Menu, CodexSkillTabOptions, Delete
        picker.interacting := false
    }
}

RenameCodexSkillTab(index) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    if (!picker.settings || !picker.sections[index]
        || !PromptForCodexSkillSectionTitle(picker.settings, "Rename tab", picker.sections, index, title))
        return
    sections := CopyCodexSkillSections(picker.sections)
    sections[index].title := title
    SaveCodexSkillSections(sections, "", picker.activeSection, index)
}

MoveCodexSkillSettingsTab(index, destination) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    if (!picker.settings || !picker.sections[index] || !picker.sections[destination])
        return
    sections := CopyCodexSkillSections(picker.sections)
    MoveCodexSkillSection(sections, index, destination)
    SaveCodexSkillSections(sections)
}
