InstallCodexSkillTabDrag(picker, control) {
    if (!picker.tabDragCallback)
        picker.tabDragCallback := RegisterCallback("CodexSkillTabWindowProc", "Fast", 6)
    DllCall("comctl32\SetWindowSubclass", "Ptr", control, "Ptr", picker.tabDragCallback, "Ptr", 1, "Ptr", 0)
}

RemoveCodexSkillTabDrag(picker) {
    CancelCodexSkillTabDrag(picker)
    if (!picker.tabDragCallback)
        return
    for _, control in picker.tabButtons
        DllCall("comctl32\RemoveWindowSubclass", "Ptr", control, "Ptr", picker.tabDragCallback, "Ptr", 1)
    DllCall("GlobalFree", "Ptr", picker.tabDragCallback, "Ptr")
}

CodexSkillTabWindowProc(control, message, wParam, point, id, data) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    if (message = 0x0201 || message = 0x0203) {  ; WM_LBUTTONDOWN or WM_LBUTTONDBLCLK
        if (StartCodexSkillTabGesture(picker, control, point))
            return 0
    } else if (control = picker.tabDrag.control) {
        if (message = 0x0200) {  ; WM_MOUSEMOVE
            ReadCodexSkillTabPoint(control, point, x, y)
            UpdateCodexSkillTabDrag(picker, x, y)
            return 0
        }
        if (message = 0x0202) {  ; WM_LBUTTONUP
            ReadCodexSkillTabPoint(control, point, x, y)
            FinishCodexSkillTabDrag(picker, x, y)
            return 0
        }
        if (message = 0x0215)  ; WM_CAPTURECHANGED
            CancelCodexSkillTabDrag(picker)
    }
    result := DllCall("comctl32\DefSubclassProc", "Ptr", control, "UInt", message, "Ptr", wParam, "Ptr", point, "Ptr")
    if (message = 0x000F && control = picker.tabButtons[picker.tabDrag.target])  ; WM_PAINT
        DrawCodexSkillTabDropMarker(control, picker.tabDrag.target > picker.tabDrag.index)
    return result
}

StartCodexSkillTabGesture(picker, control, point) {
    index := picker.tabIndices[control]
    if (!index || picker.settings || picker.interacting || !WinActive("ahk_id " picker.window))
        return false

    ReadCodexSkillTabPoint(control, point, x, y)
    DllCall("SetCapture", "Ptr", control, "Ptr")
    if (DllCall("GetCapture", "Ptr") != control)
        return false
    picker.tabDrag := {control: control, index: index, x: x, y: y, moved: false, target: 0}
    ClearCodexSkillButtonHover(picker)
    return true
}

ReadCodexSkillTabPoint(control, coordinates, ByRef x, ByRef y) {
    VarSetCapacity(point, 8, 0)
    NumPut(((coordinates & 0xFFFF) ^ 0x8000) - 0x8000, point, 0, "Int")
    NumPut((((coordinates >> 16) & 0xFFFF) ^ 0x8000) - 0x8000, point, 4, "Int")
    DllCall("ClientToScreen", "Ptr", control, "Ptr", &point)
    x := NumGet(point, 0, "Int")
    y := NumGet(point, 4, "Int")
}

UpdateCodexSkillTabDrag(picker, x, y) {
    drag := picker.tabDrag
    if (!drag.moved) {
        horizontal := DllCall("GetSystemMetrics", "Int", 68)  ; SM_CXDRAG
        vertical := DllCall("GetSystemMetrics", "Int", 69)  ; SM_CYDRAG
        if (Abs(x - drag.x) < horizontal && Abs(y - drag.y) < vertical)
            return
        drag.moved := true
        DllCall("InvalidateRect", "Ptr", drag.control, "Ptr", 0, "Int", 0)
    }

    target := GetCodexSkillTabAtPoint(picker, x, y)
    if (target = drag.index)
        target := 0
    if (target = drag.target)
        return
    previous := drag.target
    drag.target := target
    InvalidateCodexSkillTab(picker, previous)
    InvalidateCodexSkillTab(picker, target)
}

GetCodexSkillTabAtPoint(picker, x, y) {
    VarSetCapacity(bounds, 16, 0)
    for index, section in picker.sections {
        if (DllCall("GetWindowRect", "Ptr", picker.tabButtons[index], "Ptr", &bounds)
            && x >= NumGet(bounds, 0, "Int") && x < NumGet(bounds, 8, "Int")
            && y >= NumGet(bounds, 4, "Int") && y < NumGet(bounds, 12, "Int"))
            return index
    }
    return 0
}

FinishCodexSkillTabDrag(picker, x, y) {
    UpdateCodexSkillTabDrag(picker, x, y)
    drag := picker.tabDrag
    CancelCodexSkillTabDrag(picker)
    if (drag.target || (!drag.moved && GetCodexSkillTabAtPoint(picker, x, y) = drag.index)) {
        finish := Func("CompleteCodexSkillTabGesture").Bind(picker.window, drag)
        SetTimer, % finish, -1
    }
}

CompleteCodexSkillTabGesture(window, drag) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    if (picker.window != window || picker.settings || !WinActive("ahk_id " window))
        return
    if (!drag.moved) {
        ActivateCodexSkillPickerTab(picker, drag.index)
        return
    }
    sections := CopyCodexSkillSections(picker.sections)
    MoveCodexSkillSection(sections, drag.index, drag.target)
    SaveCodexSkillSections(sections)
}

CancelCodexSkillTabDrag(picker) {
    if (!IsObject(drag := picker.tabDrag))
        return
    picker.tabDrag := ""
    if (DllCall("GetCapture", "Ptr") = drag.control)
        DllCall("ReleaseCapture")
    InvalidateCodexSkillTab(picker, drag.index)
    InvalidateCodexSkillTab(picker, drag.target)
}

InvalidateCodexSkillTab(picker, index) {
    if (control := picker.tabButtons[index])
        DllCall("InvalidateRect", "Ptr", control, "Ptr", 0, "Int", 0)
}

DrawCodexSkillTabDropMarker(control, trailing) {
    VarSetCapacity(bounds, 16, 0)
    DllCall("GetClientRect", "Ptr", control, "Ptr", &bounds)
    inset := Max(2, Round(4 * A_ScreenDPI / 96))
    width := Max(2, Round(2 * A_ScreenDPI / 96))
    x := trailing ? NumGet(bounds, 8, "Int") - width - 1 : 1
    VarSetCapacity(line, 16)
    NumPut(x, line, 0, "Int")
    NumPut(inset, line, 4, "Int")
    NumPut(x + width, line, 8, "Int")
    NumPut(NumGet(bounds, 12, "Int") - inset, line, 12, "Int")
    dc := DllCall("GetDC", "Ptr", control, "Ptr")
    brush := DllCall("gdi32\CreateSolidBrush", "UInt", 0xC7D4C2, "Ptr")
    DllCall("FillRect", "Ptr", dc, "Ptr", &line, "Ptr", brush)
    DllCall("gdi32\DeleteObject", "Ptr", brush)
    DllCall("ReleaseDC", "Ptr", control, "Ptr", dc)
}
