#NoEnv
#SingleInstance Off

Assert(IsCodexSkillDivider("divider:1", id) && id = 1, "legacy divider ID")
Assert(GetCodexSkillDividerLabel("divider:1", "Divider") = "Divider", "untitled settings label")
Assert(GetCodexSkillDividerLabel("divider:1", "") = "", "untitled picker rule")
Assert(!IsCodexSkillDivider("divider:2:004"), "incomplete title encoding")
Assert(!IsCodexSkillDivider("promotion-impact"), "skill is not a divider")

entry := BuildCodexSkillDivider(2, "  Work  ")
Assert(IsCodexSkillDivider(entry, id) && id = 2, "titled divider ID")
Assert(GetCodexSkillDividerLabel(entry, "Divider") == "-----Work------", "titled divider label")
Assert(BuildCodexSkillDivider(id, " ") = "divider:2", "clear title and retain ID")

title := "Work, R&D | " Chr(0x65E5) Chr(0x1F680) " 100%"
entry := BuildCodexSkillDivider(3, title)
Assert(StrSplit("one," entry ",two", ",").Length() = 3, "favorites list delimiter")
Assert(GetCodexSkillDividerTitle(entry) == title, "title round trip with punctuation and Unicode")
Assert(GetCodexSkillDividerTitle(BuildCodexSkillDivider(4, "0")) == "0", "numeric title")

FileAppend, Divider title tests passed.`n, *
ExitApp, 0

Assert(passed, description) {
    if (!passed) {
        FileAppend, % "Failed: " description "`n", **
        ExitApp, 1
    }
}

#Include %A_ScriptDir%\..\TypeClipboard.ahk
