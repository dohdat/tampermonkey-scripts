#NoEnv
#SingleInstance Off

plainText := PaintFixtureSkillRow("Audit SkedPal")
lightning := PaintFixtureSkillRow(Chr(0x26A1) Chr(0xFE0F) " Audit SkedPal", 0x5A4B3D)
rocket := PaintFixtureSkillRow(Chr(0x1F680) " Publish SkedPal")
if (plainText || !lightning || !rocket) {
    FileAppend, % "Unexpected color pixels (plain text " plainText ", lightning " lightning ", rocket " rocket ").`n", **
    ExitApp, 1
}
FileAppend, % "Skill emoji rendering passed (" lightning " lightning pixels, " rocket " rocket pixels).`n", *
ExitApp, 0

PaintFixtureSkillRow(text, fill := 0x3A322D) {
    ; Another picker window has a different control and drawing context.
    Gui, Fixture:Font, s10, Segoe UI
    Gui, Fixture:Add, ListBox, w344 hwndlist
    width := Round(344 * A_ScreenDPI / 96)
    height := Round(23 * A_ScreenDPI / 96)
    VarSetCapacity(bounds, 16, 0)
    NumPut(width, bounds, 8, "Int")
    NumPut(height, bounds, 12, "Int")
    screen := DllCall("GetDC", "Ptr", 0, "Ptr")
    dc := DllCall("gdi32\CreateCompatibleDC", "Ptr", screen, "Ptr")
    bitmap := DllCall("gdi32\CreateCompatibleBitmap", "Ptr", screen, "Int", width, "Int", height, "Ptr")
    prior := DllCall("gdi32\SelectObject", "Ptr", dc, "Ptr", bitmap, "Ptr")
    ink := 0xF4ECE5
    try {
        PaintCodexPickerControl(list, dc, &bounds, text, fill, ink, 0x3A322D, 8)
        return CountEmojiPixels(dc, width, height, ink)
    } finally {
        DllCall("gdi32\SelectObject", "Ptr", dc, "Ptr", prior)
        DllCall("gdi32\DeleteObject", "Ptr", bitmap)
        DllCall("gdi32\DeleteDC", "Ptr", dc)
        DllCall("ReleaseDC", "Ptr", 0, "Ptr", screen)
        Gui, Fixture:Destroy
    }
}

CountEmojiPixels(dc, width, height, ink) {
    colorful := 0
    Loop, %height% {
        y := A_Index - 1
        Loop, % Min(width, Round(48 * A_ScreenDPI / 96)) {
            pixel := DllCall("gdi32\GetPixel", "Ptr", dc, "Int", A_Index - 1, "Int", y, "UInt")
            red := pixel & 0xFF, blue := (pixel >> 16) & 0xFF
            ; Both emoji have bright red/orange details beyond the row's text and ClearType colors.
            if (red > (ink & 0xFF) && red - blue > 100)
                colorful++
        }
    }
    return colorful
}

#Include %A_ScriptDir%\..\TypeClipboard.ahk
