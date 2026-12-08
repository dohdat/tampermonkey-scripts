#NoEnv
#SingleInstance Off

path := A_Temp "\TypeClipboard-aliases-" DllCall("GetCurrentProcessId") ".ini"
skills := ["commit-push-branch", "merge-with-main", "qe-handoff"]
aliases := LoadCodexSkillAliases(path, skills)
sections := ParseCodexSkillSections("commit-push-branch,merge-with-main")
divider := AddCodexSkillDivider(sections, 1, 0, "Work")
Assert(GetCodexSkillRowLabel(sections, skills[1], aliases) == "$commit-push-branch", "missing aliases use the original label")

IniWrite, 0, %path%, Picker, PressEnterAfterInsert
IniWrite, % SerializeCodexSkillSections(sections), %path%, Sections, Skills
alias := "Publish, QA | " Chr(0x65E5) Chr(0x1F680)
Assert(SaveCodexSkillAlias(path, aliases, skills[1], "  " alias " "), "save a trimmed Unicode alias")
Assert(SaveCodexSkillAlias(path, aliases, skills[3], "QE review"), "save an alias for an unassigned skill")
Assert(GetCodexSkillRowLabel(sections, "COMMIT-PUSH-BRANCH", aliases) == alias, "labels resolve case-insensitively")
Assert(GetCodexSkillRowLabel(sections, divider, aliases) == "-----Work------", "divider labels stay intact")

aliases := LoadCodexSkillAliases(path, skills)
Assert(GetCodexSkillAlias(aliases, skills[1]) == alias, "alias survives reopening")
Assert(GetCodexSkillRowLabel(sections, skills[2], aliases) == "$merge-with-main", "other skills keep their original labels")
rows := GetVisibleCodexSkillTabEntries(sections, skills, 1, "publish", true, aliases)
Assert(rows.Length() = 1 && rows[1] == skills[1], "tab search finds aliases and returns original skill IDs")
rows := GetVisibleCodexSkillEntries(sections, skills, true, "publish", aliases)
Assert(rows.Length() = 2 && rows[1] == "section:1" && rows[2] == skills[1], "settings tab search finds aliases")
rows := GetVisibleCodexSkillEntries(sections, skills, false, "qe review", aliases)
Assert(rows.Length() = 1 && rows[1] == skills[3], "All skills searches aliases for unassigned skills")
rows := GetVisibleCodexSkillEntries(sections, skills, false, "commit-push", aliases)
Assert(rows.Length() = 1 && rows[1] == skills[1], "original names stay searchable")

Assert(SaveCodexSkillAlias(path, aliases, skills[1], "Shipping"), "edit an existing alias")
Assert(SaveCodexSkillAlias(path, aliases, skills[3], "  "), "clear an alias")
aliases := LoadCodexSkillAliases(path, skills)
Assert(GetCodexSkillAlias(aliases, skills[1]) == "Shipping" && GetCodexSkillAlias(aliases, skills[3]) == "", "edits and removals persist independently")
Assert(SerializeCodexSkillSections(LoadCodexSkillSections(path)) == SerializeCodexSkillSections(sections), "tab settings are preserved")
IniRead, pressEnter, %path%, Picker, PressEnterAfterInsert
Assert(pressEnter = 0, "picker preferences are preserved")

FileDelete, %path%
FileAppend, Skill alias tests passed.`n, *
ExitApp, 0

Assert(passed, description) {
    if (!passed) {
        FileAppend, % "Failed: " description "`n", **
        ExitApp, 1
    }
}

#Include %A_ScriptDir%\..\TypeClipboard.ahk
