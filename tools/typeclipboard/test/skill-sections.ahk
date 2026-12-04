#NoEnv
#SingleInstance Off

legacy := "skedpal-extension-publish,skedpal-performance-audit"
    . ",divider:1:0057006F0072006B,promotion-impact,commit-push-branch"
    . ",divider:2,record-bug-repro,SKEDPAL-PERFORMANCE-AUDIT"
sections := ParseCodexSkillSections(legacy)
Assert(sections.Length() = 3, "legacy section count")
Assert(sections[1].title == "SkedPal" && sections[1].entries.Length() = 2, "leading SkedPal group")
Assert(sections[2].title == "Work" && sections[2].entries[1] == "promotion-impact", "legacy title and order")
Assert(sections[3].title == "Section 3" && sections[3].entries.Length() = 1, "unnamed divider and duplicate skill")
mixed := ParseCodexSkillSections("skedpal-extension-publish,merge-with-main")
Assert(mixed[1].title == "General", "mixed legacy skills go in General")
duplicates := ParseCodexSkillSections("divider:1:0057006F0072006B,divider:2:0057006F0072006B")
Assert(duplicates[1].title == "Work" && duplicates[2].title == "Work 2", "duplicate legacy titles remain distinct")
Assert(HasCodexSkillSectionTitle(sections, "work") && !HasCodexSkillSectionTitle(sections, "work", 2), "case-insensitive name validation")

copy := CopyCodexSkillSections(sections)
title := "Personal, R&D | " Chr(0x65E5) Chr(0x1F680)
copy.Push({title: title, entries: []})
copy.Push({title: "Empty", entries: []})
Assert(AssignCodexSkillToSection(copy, "promotion-impact", 4), "move between sections")
Assert(!AssignCodexSkillToSection(copy, "promotion-impact", 4), "same section leaves order intact")
Assert(AssignCodexSkillToSection(copy, "record-bug-repro", 0), "remove assignment")
Assert(sections[2].entries[1] == "promotion-impact", "working copy leaves original unchanged")
roundTrip := ParseCodexSkillSections(SerializeCodexSkillSections(copy))
Assert(roundTrip[4].title == title && roundTrip[4].entries[1] == "promotion-impact", "Unicode title and assignment round trip")
Assert(roundTrip[5].title == "Empty" && !roundTrip[5].entries.Length(), "empty section round trip")
Assert(!FindCodexSkillEntrySection(roundTrip, "record-bug-repro"), "removed assignment stays removed")

installed := ["commit-push-branch", "promotion-impact", "record-bug-repro", "skedpal-extension-publish"]
visible := GetVisibleCodexSkillEntries(roundTrip, installed, true, "")
Assert(visible[2] == "skedpal-extension-publish" && visible[3] == "section:2", "skip uninstalled skills")
Assert(visible[8] == "section:5", "show empty sections")
visible := GetVisibleCodexSkillEntries(roundTrip, installed, true, "personal")
Assert(visible.Length() = 2 && visible[2] == "promotion-impact", "search by section name")
visible := GetVisibleCodexSkillEntries(roundTrip, installed, true, "commit")
Assert(visible.Length() = 2 && visible[1] == "section:2", "search by skill name")
visible := GetVisibleCodexSkillEntries(roundTrip, installed, false, "record")
Assert(visible.Length() = 1 && visible[1] == "record-bug-repro", "unassigned skill remains in All skills")
visible := GetVisibleCodexSkillTabEntries(roundTrip, installed, 2, "")
Assert(visible.Length() = 1 && visible[1] == "commit-push-branch", "Work tab only shows its skills")
Assert(!GetVisibleCodexSkillTabEntries(roundTrip, installed, 2, "promotion").Length(), "search stays in the current tab")
Assert(GetVisibleCodexSkillTabEntries(roundTrip, installed, 0, "promotion")[1] == "promotion-impact", "All skills searches across tabs")
Assert(!GetVisibleCodexSkillTabEntries(roundTrip, installed, 5, "").Length(), "new tab can be empty")
Assert(FindCodexSkillSectionByTitle(roundTrip, title) = 4, "find existing tab by name")

visible := GetVisibleCodexSkillEntries(sections, installed, true, "")
target := GetCodexSkillReorderTarget(sections, visible, "section:2", -1)
ReorderCodexSkillEntry(sections, "section:2", target)
Assert(sections[1].title == "Work" && sections[1].entries[2] == "commit-push-branch", "move entire section")
visible := GetVisibleCodexSkillEntries(sections, installed, true, "")
target := GetCodexSkillReorderTarget(sections, visible, "commit-push-branch", -1)
ReorderCodexSkillEntry(sections, "commit-push-branch", target)
Assert(sections[1].entries[1] == "commit-push-branch", "reorder within section")
Assert(GetCodexSkillReorderTarget(sections, visible, "commit-push-branch", 1) == "", "arrow cannot cross section")

MoveCodexSkillSection(roundTrip, 4, 1)
Assert(roundTrip[1].title == title && roundTrip[1].entries[1] == "promotion-impact", "drag carries all skills across tabs")
Assert(roundTrip[2].title == "SkedPal" && roundTrip[3].title == "Work", "leftward drag shifts intervening tabs")
MoveCodexSkillSection(roundTrip, 1, 4)
Assert(roundTrip[4].title == title && roundTrip[1].title == "SkedPal" && roundTrip[3].title == "Section 3", "rightward drag shifts intervening tabs back")

withDividers := CopyCodexSkillSections(roundTrip)
namedDivider := AddCodexSkillDivider(withDividers, 1, 1, title)
plainDivider := AddCodexSkillDivider(withDividers, 2, 0, "")
Assert(GetCodexSkillDividerId(namedDivider) = 1 && GetCodexSkillDividerId(plainDivider) = 2, "unique divider IDs across tabs")
Assert(GetCodexSkillRowLabel(withDividers, namedDivider) == "-----" title "------", "named divider label")
Assert(GetCodexSkillRowLabel(withDividers, plainDivider) == "Divider", "untitled divider label in settings")
Assert(DecodeCodexSkillTitle(EncodeCodexSkillTitle("tab-divider:3", "0")) == "0", "numeric divider title")
withDividers := ParseCodexSkillSections(SerializeCodexSkillSections(withDividers))
Assert(withDividers[1].entries[2] == namedDivider && withDividers[2].entries[1] == plainDivider, "dividers persist at their positions inside each tab")
Assert(DecodeCodexSkillTitle(namedDivider) == title && DecodeCodexSkillTitle(plainDivider) == "", "named and plain title round trip")
rows := GetVisibleCodexSkillTabEntries(withDividers, installed, 2, "")
Assert(rows.Length() = 2 && rows[1] == plainDivider && rows[2] == "commit-push-branch", "opening a tab displays its own divider")
Assert(FindCodexSkillPickerRow(rows, 1, 1) = 2 && !FindCodexSkillPickerRow(rows, 1, -1), "keyboard can skip the leading divider")
Assert(GetVisibleCodexSkillTabEntries(withDividers, installed, 2, "commit").Length() = 1, "search omits dividers")
Assert(GetVisibleCodexSkillTabEntries(withDividers, installed, 0, "").Length() = installed.Length(), "All skills omits dividers")
visible := GetVisibleCodexSkillEntries(withDividers, installed, true, "")
target := GetCodexSkillReorderTarget(withDividers, visible, plainDivider, 1)
ReorderCodexSkillEntry(withDividers, plainDivider, target)
visible := GetVisibleCodexSkillEntries(withDividers, installed, true, "")
Assert(withDividers[2].entries[2] == plainDivider && !GetCodexSkillReorderTarget(withDividers, visible, plainDivider, 1), "divider cannot move across tab headers")
MoveCodexSkillSection(withDividers, 2, 1)
Assert(withDividers[1].title == "Work" && withDividers[1].entries[2] == plainDivider, "dragging tab keeps its divider")
AssignCodexSkillToSection(withDividers, "commit-push-branch", 2)
Assert(withDividers[1].entries[1] == plainDivider && withDividers[2].entries[4] == "commit-push-branch", "moving a skill leaves its tab divider in place")

path := A_Temp "\TypeClipboard-sections-" DllCall("GetCurrentProcessId") ".ini"
IniWrite, %legacy%, %path%, Favorites, Skills
Assert(LoadCodexSkillSections(path)[2].title == "Work", "load legacy settings")
IniWrite, % SerializeCodexSkillSections(roundTrip), %path%, Sections, Skills
Assert(LoadCodexSkillSections(path)[4].title == title, "prefer saved sections")
IniWrite, % "", %path%, Sections, Skills
Assert(LoadCodexSkillSections(path).Length() = 0, "empty saved sections do not restore legacy settings")
FileDelete, %path%

FileAppend, Skill sections tests passed.`n, *
ExitApp, 0

Assert(passed, description) {
    if (!passed) {
        FileAppend, % "Failed: " description "`n", **
        ExitApp, 1
    }
}

#Include %A_ScriptDir%\..\TypeClipboard.ahk
