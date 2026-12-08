GetCodexSkillAliasKey(skill) {
    StringLower, skill, skill
    return "_" skill
}

GetCodexSkillAlias(aliases, skill) {
    return IsObject(aliases) ? aliases[GetCodexSkillAliasKey(skill)] : ""
}

LoadCodexSkillAliases(path, skills) {
    aliases := {}
    if (!FileExist(path))
        return aliases
    for _, skill in skills {
        IniRead, encoded, %path%, Aliases, %skill%, %A_Space%
        if (RegExMatch(encoded, "^(?:[0-9A-F]{4})+\z"))
            aliases[GetCodexSkillAliasKey(skill)] := DecodeCodexSkillText(encoded)
    }
    return aliases
}

SaveCodexSkillAlias(path, aliases, skill, alias) {
    alias := Trim(alias)
    IniWrite, % EncodeCodexSkillText(alias), %path%, Aliases, %skill%
    if (ErrorLevel)
        return false
    aliases[GetCodexSkillAliasKey(skill)] := alias
    return true
}

EditCodexSkillAlias(skill) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    view := picker.settings ? picker.settings : picker
    if (!view.window || !FindCodexSkillIndex(picker.skills, skill))
        return

    current := GetCodexSkillAlias(picker.aliases, skill)
    prompt := "Display name for $" skill ". Leave blank to use the original name."
    Gui, % view.gui ":+OwnDialogs"
    wasInteracting := picker.interacting
    picker.interacting := true
    try {
        InputBox, alias, Skill alias, %prompt%,, 360, 148,,,,, %current%
        if (ErrorLevel || Trim(alias) == current)
            return
        if (!SaveCodexSkillAlias(picker.settingsPath, picker.aliases, skill, alias)) {
            MsgBox, 48, Skill alias, Could not save the skill alias.
            return
        }
        RefreshCodexSkillPicker(skill)
    } finally {
        picker.interacting := wasInteracting
    }
}
