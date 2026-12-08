DrawCodexSkillColorText(dc, bounds, text, fill, ink) {
    static renderer
    if (!RegExMatch(text, "[^\x00-\x7F]"))
        return false
    ; Keep the Direct2D target between popup windows. Draw binds it to the current DC.
    if (!renderer)
        renderer := new CodexSkillColorTextRenderer
    return renderer.Draw(dc, bounds, text, fill, ink)
}

class CodexSkillColorTextRenderer {
    __New() {
        ; Keep the system DLLs loaded while their COM vtables are in use.
        this.d2dModule := DllCall("LoadLibraryW", "WStr", A_WinDir "\System32\d2d1.dll", "Ptr")
        this.dwriteModule := DllCall("LoadLibraryW", "WStr", A_WinDir "\System32\dwrite.dll", "Ptr")
        if (!this.d2dModule || !this.dwriteModule)
            return

        ; ID2D1Factory and IDWriteFactory.
        VarSetCapacity(iid, 16, 0)
        DllCall("ole32\CLSIDFromString", "WStr", "{06152247-6F50-465A-9245-118BFD3B6007}", "Ptr", &iid)
        DllCall("d2d1\D2D1CreateFactory", "UInt", 0, "Ptr", &iid, "Ptr", 0, "PtrP", factory)
        this.factory := factory
        if (!factory)
            return

        DllCall("ole32\CLSIDFromString", "WStr", "{B859EE5A-D838-4B5B-A2E8-1ADC7D93DB48}", "Ptr", &iid)
        DllCall("dwrite\DWriteCreateFactory", "UInt", 0, "Ptr", &iid, "PtrP", writeFactory)
        if (!writeFactory)
            return
        try {
            ; Match the 10 pt Segoe UI list font in physical pixels.
            size := Round(10 * A_ScreenDPI / 72)
            DllCall(CodexSkillComMethod(writeFactory, 15), "Ptr", writeFactory, "WStr", "Segoe UI"
                , "Ptr", 0, "UInt", 400, "UInt", 0, "UInt", 5, "Float", size, "WStr", "", "PtrP", format)
            this.format := format
            if (!format)
                return
            DllCall(CodexSkillComMethod(format, 4), "Ptr", format, "UInt", 2)  ; SetParagraphAlignment(CENTER)
            DllCall(CodexSkillComMethod(format, 5), "Ptr", format, "UInt", 1)  ; SetWordWrapping(NO_WRAP)
            DllCall(CodexSkillComMethod(writeFactory, 20), "Ptr", writeFactory, "Ptr", format, "PtrP", ellipsis)
            if (ellipsis) {
                VarSetCapacity(trimming, 12, 0)
                NumPut(1, trimming, 0, "UInt")  ; DWRITE_TRIMMING_GRANULARITY_CHARACTER
                DllCall(CodexSkillComMethod(format, 9), "Ptr", format, "Ptr", &trimming, "Ptr", ellipsis)
                ObjRelease(ellipsis)
            }
        } finally {
            ObjRelease(writeFactory)
        }
    }

    __Delete() {
        this.ReleaseTarget()
        if (this.format)
            ObjRelease(this.format)
        if (this.factory)
            ObjRelease(this.factory)
        if (this.d2dModule)
            DllCall("FreeLibrary", "Ptr", this.d2dModule)
        if (this.dwriteModule)
            DllCall("FreeLibrary", "Ptr", this.dwriteModule)
    }

    CreateTarget() {
        VarSetCapacity(properties, 28, 0)  ; D2D1_RENDER_TARGET_PROPERTIES
        NumPut(87, properties, 4, "UInt")  ; DXGI_FORMAT_B8G8R8A8_UNORM
        NumPut(3, properties, 8, "UInt")  ; D2D1_ALPHA_MODE_IGNORE
        NumPut(96, properties, 12, "Float")
        NumPut(96, properties, 16, "Float")
        DllCall(CodexSkillComMethod(this.factory, 16), "Ptr", this.factory, "Ptr", &properties, "PtrP", target)
        if (!target)
            return false

        this.target := target
        CodexSkillD2DColor(color, 0)
        DllCall(CodexSkillComMethod(target, 8), "Ptr", target, "Ptr", &color, "Ptr", 0, "PtrP", brush)
        this.brush := brush
        if (!brush)
            this.ReleaseTarget()
        return !!brush
    }

    ReleaseTarget() {
        if (this.brush)
            ObjRelease(this.brush)
        if (this.target)
            ObjRelease(this.target)
        this.brush := this.target := 0
    }

    Draw(dc, bounds, text, fill, ink) {
        if (!this.format)
            return false
        ; Keep the Direct2D fill inside the rounded row.
        left := NumGet(bounds + 0, 0, "Int")
        top := NumGet(bounds + 0, 4, "Int") + 2
        right := NumGet(bounds + 0, 8, "Int")
        bottom := NumGet(bounds + 0, 12, "Int") - 2
        width := right - left
        height := bottom - top
        if (width <= 0 || height <= 0 || (!this.target && !this.CreateTarget()))
            return false

        target := this.target
        VarSetCapacity(paintRect, 16)
        NumPut(left, paintRect, 0, "Int")
        NumPut(top, paintRect, 4, "Int")
        NumPut(right, paintRect, 8, "Int")
        NumPut(bottom, paintRect, 12, "Int")
        if (DllCall(CodexSkillComMethod(target, 57), "Ptr", target, "Ptr", dc, "Ptr", &paintRect) < 0) {  ; BindDC
            this.ReleaseTarget()
            return false
        }
        VarSetCapacity(layout, 16, 0)  ; D2D1_RECT_F relative to the bound area
        NumPut(width, layout, 8, "Float")
        NumPut(height, layout, 12, "Float")
        CodexSkillD2DColor(background, fill)
        CodexSkillD2DColor(foreground, ink)
        DllCall(CodexSkillComMethod(this.brush, 8), "Ptr", this.brush, "Ptr", &foreground)  ; SetColor
        DllCall(CodexSkillComMethod(target, 48), "Ptr", target)  ; BeginDraw
        DllCall(CodexSkillComMethod(target, 47), "Ptr", target, "Ptr", &background)  ; Clear
        DllCall(CodexSkillComMethod(target, 27), "Ptr", target, "WStr", text, "UInt", StrLen(text)
            , "Ptr", this.format, "Ptr", &layout, "Ptr", this.brush, "UInt", 6, "UInt", 0)  ; DrawText(CLIP | ENABLE_COLOR_FONT)
        if (DllCall(CodexSkillComMethod(target, 49), "Ptr", target, "Ptr", 0, "Ptr", 0) >= 0)  ; EndDraw
            return true
        this.ReleaseTarget()
        return false
    }
}

CodexSkillComMethod(instance, slot) {
    return NumGet(NumGet(instance + 0, 0, "Ptr"), slot * A_PtrSize, "Ptr")
}

CodexSkillD2DColor(ByRef color, colorRef) {
    ; Convert a GDI COLORREF to D2D1_COLOR_F.
    VarSetCapacity(color, 16, 0)
    NumPut((colorRef & 0xFF) / 255, color, 0, "Float")
    NumPut(((colorRef >> 8) & 0xFF) / 255, color, 4, "Float")
    NumPut(((colorRef >> 16) & 0xFF) / 255, color, 8, "Float")
    NumPut(1, color, 12, "Float")
}
