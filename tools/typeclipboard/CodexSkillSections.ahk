LoadCodexSkillSections(path) {
    IniRead, entries, %path%, Sections, Skills, __legacy__
    if (entries != "__legacy__")
        return ParseCodexSkillSections(entries)

    IniRead, entries, %path%, Favorites, Skills, commit-push-branch
    return ParseCodexSkillSections(entries)
}

ParseCodexSkillSections(entries) {
    sections := []
    section := ""
    seenSkills := {}
    seenDividers := {}
    for _, entry in StrSplit(entries, ",") {
        entry := Trim(entry)
        StringLower, skillKey, entry
        if (RegExMatch(entry, "^(?:section|divider):[1-9]\d*(?::(?:[0-9A-F]{4})+)?\z")) {
            section := {title: DecodeCodexSkillTitle(entry), entries: []}
            sections.Push(section)
        } else if (id := GetCodexSkillDividerId(entry)) {
            if (section && !seenDividers.HasKey(id)) {
                section.entries.Push(entry)
                seenDividers[id] := true
            }
        } else if (RegExMatch(entry, "^[a-zA-Z0-9][a-zA-Z0-9_-]*$") && !seenSkills.HasKey(skillKey)) {
            if (!section) {
                section := {title: "", entries: []}
                sections.Push(section)
            }
            section.entries.Push(entry)
            seenSkills[skillKey] := true
        }
    }

    seenTitles := {}
    for index, section in sections {
        title := section.title
        StringLower, titleKey, title
        if (title = "" || seenTitles.HasKey("_" titleKey)) {
            title := title != "" ? title : GetLegacyCodexSkillSectionTitle(section.entries, index)
            section.title := title
            suffix := 2
            while (HasCodexSkillSectionTitle(sections, section.title, index))
                section.title := title " " suffix++
            StringLower, titleKey, % section.title
        }
        seenTitles["_" titleKey] := true
    }
    return sections
}

GetLegacyCodexSkillSectionTitle(skills, index) {
    if (index > 1)
        return "Section " index
    if (!skills.Length())
        return "General"
    for _, skill in skills {
        if (!RegExMatch(skill, "i)^skedpal-"))
            return "General"
    }
    return "SkedPal"
}

EncodeCodexSkillTitle(entry, title) {
    ; The INI list uses comma delimiters, so encode titles as UTF-16 units.
    return title = "" ? entry : entry ":" EncodeCodexSkillText(title)
}

DecodeCodexSkillTitle(entry) {
    return DecodeCodexSkillText(StrSplit(entry, ":",, 3)[3])
}

EncodeCodexSkillText(text) {
    encoded := ""
    Loop, % StrLen(text)
        encoded .= Format("{:04X}", NumGet(&text + 2 * (A_Index - 1), "UShort"))
    return encoded
}

DecodeCodexSkillText(encoded) {
    length := StrLen(encoded) // 4
    if (!length)
        return ""
    VarSetCapacity(title, (length + 1) * 2, 0)
    Loop, %length%
        NumPut("0x" SubStr(encoded, 4 * (A_Index - 1) + 1, 4), title, 2 * (A_Index - 1), "UShort")
    return StrGet(&title, length, "UTF-16")
}

SerializeCodexSkillSections(sections) {
    entries := ""
    for index, section in sections {
        entries .= (entries = "" ? "" : ",") EncodeCodexSkillTitle("section:" index, section.title)
        for _, entry in section.entries
            entries .= "," entry
    }
    return entries
}

HasCodexSkillSectionTitle(sections, title, exceptIndex := 0) {
    return FindCodexSkillSectionByTitle(sections, title, exceptIndex) != 0
}

FindCodexSkillSectionByTitle(sections, title, exceptIndex := 0) {
    for index, section in sections {
        if (index != exceptIndex && ("_" section.title) = ("_" title))
            return index
    }
    return 0
}

CopyCodexSkillSections(sections) {
    copy := []
    for _, section in sections
        copy.Push({title: section.title, entries: section.entries.Clone()})
    return copy
}

FindCodexSkillEntrySection(sections, entry, ByRef entryIndex := 0) {
    for index, section in sections {
        entryIndex := FindCodexSkillIndex(section.entries, entry)
        if (entryIndex)
            return index
    }
    return 0
}

AssignCodexSkillToSection(sections, skill, destination) {
    current := FindCodexSkillEntrySection(sections, skill, skillIndex)
    if (current = destination)
        return false
    if (current)
        sections[current].entries.RemoveAt(skillIndex)
    if (destination)
        sections[destination].entries.Push(skill)
    return true
}

GetCodexSkillHeaderIndex(entry) {
    return InStr(entry, "section:") = 1 ? SubStr(entry, 9) + 0 : 0
}

GetCodexSkillDividerId(entry) {
    return RegExMatch(entry, "^tab-divider:([1-9]\d*)(?::(?:[0-9A-F]{4})+)?\z", parts) ? parts1 + 0 : 0
}

AddCodexSkillDivider(sections, sectionIndex, afterIndex, title) {
    nextId := 1
    for _, section in sections {
        for _, entry in section.entries
            nextId := Max(nextId, GetCodexSkillDividerId(entry) + 1)
    }
    divider := EncodeCodexSkillTitle("tab-divider:" nextId, title)
    sections[sectionIndex].entries.InsertAt(afterIndex + 1, divider)
    return divider
}

GetVisibleCodexSkillEntries(sections, installed, sectionsOnly, search, aliases := "") {
    if (!sectionsOnly)
        return GetVisibleCodexSkillTabEntries(sections, installed, 0, search, true, aliases)

    visible := []
    for index, section in sections {
        matchesTitle := search = "" || InStr(section.title, search)
        matchingSkills := GetVisibleCodexSkillTabEntries(sections, installed, index, matchesTitle ? "" : search, search = "", aliases)
        if (matchesTitle || matchingSkills.Length())
            visible.Push("section:" index, matchingSkills*)
    }
    return visible
}

GetVisibleCodexSkillTabEntries(sections, installed, index, search, showDividers := true, aliases := "") {
    visible := []
    entries := index ? sections[index].entries : installed
    for _, entry in entries {
        if (GetCodexSkillDividerId(entry) ? showDividers && search = ""
            : (search = "" || InStr(entry, search) || InStr(GetCodexSkillAlias(aliases, entry), search))
                && (!index || FindCodexSkillIndex(installed, entry)))
            visible.Push(entry)
    }
    return visible
}

GetCodexSkillReorderTarget(sections, visible, entry, direction) {
    if (header := GetCodexSkillHeaderIndex(entry)) {
        neighbor := header + direction
        return neighbor >= 1 && neighbor <= sections.Length() ? "section:" neighbor : ""
    }
    if (row := FindCodexSkillIndex(visible, entry)) {
        neighbor := visible[row + direction]
        if (!GetCodexSkillHeaderIndex(neighbor))
            return neighbor
    }
    return ""
}

ReorderCodexSkillEntry(sections, entry, neighbor) {
    if (first := GetCodexSkillHeaderIndex(entry)) {
        MoveCodexSkillSection(sections, first, GetCodexSkillHeaderIndex(neighbor))
        return
    }
    sectionIndex := FindCodexSkillEntrySection(sections, entry, first)
    items := sections[sectionIndex].entries
    second := FindCodexSkillIndex(items, neighbor)
    original := items[first]
    items[first] := items[second]
    items[second] := original
}

MoveCodexSkillSection(sections, from, to) {
    section := sections.RemoveAt(from)
    sections.InsertAt(to, section)
}
