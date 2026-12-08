#NoEnv
#SingleInstance Off

; Give the picker a controlled foreground target and a fixture-local settings path.
Gui, Fixture:Add, Edit, w300
Gui, Fixture:Show
ShowCodexSkillPicker()
ShowCodexSkillSettings()
settings := CodexSkillPicker.settings
if (!settings.window)
    FailAlignmentTest("Settings did not open.")

closeInk := MeasureHeaderIcon(settings, settings.closeButton)
for _, pressEnter in [false, true] {
    CodexSkillPicker.pressEnter := pressEnter
    toggleInk := MeasureHeaderIcon(settings, settings.pressEnterButton)
    state := pressEnter ? "on" : "off"
    FileAppend, % "Enter " state ": " toggleInk.x ", " toggleInk.y "; Close: " closeInk.x ", " closeInk.y ".`n", *
    if (Abs(toggleInk.y - closeInk.y) > 1 || Abs(toggleInk.x) > 0.5 || Abs(toggleInk.y) > 0.5)
        FailAlignmentTest("Enter " state " icon is misaligned.")
}

FileAppend, Settings header alignment tests passed.`n, *
ExitApp, 0

MeasureHeaderIcon(settings, control) {
    VarSetCapacity(rect, 16, 0)
    DllCall("GetClientRect", "Ptr", control, "Ptr", &rect)
    width := NumGet(rect, 8, "Int")
    height := NumGet(rect, 12, "Int")
    screen := DllCall("GetDC", "Ptr", 0, "Ptr")
    dc := DllCall("gdi32\CreateCompatibleDC", "Ptr", screen, "Ptr")
    bitmap := DllCall("gdi32\CreateCompatibleBitmap", "Ptr", screen, "Int", width, "Int", height, "Ptr")
    previous := DllCall("gdi32\SelectObject", "Ptr", dc, "Ptr", bitmap, "Ptr")
    DrawCodexSkillPickerButton(settings, control, dc, &rect, 0)

    left := width, top := height, right := -1, bottom := -1
    Loop, % height - 8 {
        y := A_Index + 3
        Loop, % width - 8 {
            x := A_Index + 3
            pixel := DllCall("gdi32\GetPixel", "Ptr", dc, "Int", x, "Int", y, "UInt")
            ; Find visible ink inside the button, including anti-aliased glyph edges.
            if ((pixel & 0xFF) < 128)
                continue
            left := Min(left, x), right := Max(right, x)
            top := Min(top, y), bottom := Max(bottom, y)
        }
    }
    DllCall("gdi32\SelectObject", "Ptr", dc, "Ptr", previous)
    DllCall("gdi32\DeleteObject", "Ptr", bitmap)
    DllCall("gdi32\DeleteDC", "Ptr", dc)
    DllCall("ReleaseDC", "Ptr", 0, "Ptr", screen)
    if (right < left)
        FailAlignmentTest("Header button rendered without an icon.")
    return {x: (left + right + 1 - width) / 2, y: (top + bottom + 1 - height) / 2}
}

FailAlignmentTest(message) {
    FileAppend, % message "`n", **
    ExitApp, 1
}

#Include %A_ScriptDir%\..\TypeClipboard.ahk
