StartCodexChromeDebugRelay() {
    global ChromeDebugApproval
    EnvGet, relayProfile, USERPROFILE
    FileRead, token, % relayProfile "\.codex\hooks\chrome-live.token"
    if RegExMatch(token, "^[0-9a-f]{32}$") {
        ChromeDebugApproval.relayToken := token
        OnMessage(0x004A, Func("ReceiveCodexChromeDebugSignal"))
    }
}

ReceiveCodexChromeDebugSignal(sender, packet, message, receiver) {
    global ChromeDebugApproval
    Critical
    ; WM_COPYDATA carries the Chrome PID followed by the local relay token.
    if (receiver != A_ScriptHwnd || !packet || NumGet(packet + 0, "UPtr") != 0x43544C56
        || NumGet(packet + A_PtrSize, "UInt") != 36)
        return 0
    data := NumGet(packet + 2 * A_PtrSize, "Ptr")
    if (!data || !(StrGet(data + 4, 32, "UTF-8") == ChromeDebugApproval.relayToken))
        return 0
    chromePid := NumGet(data + 0, "UInt")
    ; Reply codes for the hook: 0 unavailable, 1 armed, 2 busy, 3 existing dialog.
    if IsChromeDebugApprovalArmed()
        return 2
    StopChromeDebugApproval()
    return ArmChromeDebugApproval(chromePid)
}

HandleChromeDebugShortcut() {
    global ChromeDebugApproval
    Critical
    hwnd := GetActiveChromeDebugDialog()
    if (hwnd && hwnd = ChromeDebugApproval.pendingHwnd)
        return
    isArmed := IsChromeDebugApprovalArmed()
    StopChromeDebugApproval()

    if (hwnd) {
        ApproveChromeRemoteDebugging()
    } else if (!isArmed) {
        browser := WinActive("ahk_class Chrome_WidgetWin_1 ahk_exe chrome.exe")
        if !browser
            browser := WinExist("ahk_class Chrome_WidgetWin_1 ahk_exe chrome.exe")
        if !browser
            return
        WinGet, chromePid, PID, ahk_id %browser%
        ArmChromeDebugApproval(chromePid, true)
    }
    Critical, Off
}

IsChromeDebugApprovalArmed() {
    global ChromeDebugApproval
    return ChromeDebugApproval.chromePid && (DllCall("GetTickCount64", "Int64") < ChromeDebugApproval.expiresAt)
}

ArmChromeDebugApproval(chromePid, showTip := false) {
    global ChromeDebugApproval
    static armWindowSeconds := 6
    if (!chromePid || !WinExist("ahk_pid " chromePid " ahk_class Chrome_WidgetWin_1 ahk_exe chrome.exe"))
        return 0
    ; An already open prompt did not come from the connection about to start.
    if FindChromeDebugDialog(chromePid)
        return 3

    ChromeDebugApproval.chromePid := chromePid
    ChromeDebugApproval.expiresAt := DllCall("GetTickCount64", "Int64") + armWindowSeconds * 1000
    ChromeDebugApproval.showTip := showTip
    SetTimer, PollChromeDebugApproval, 100
    if showTip
        TrayTip, Chrome debugging, % "Armed for one request for " armWindowSeconds " seconds.", 2, 17
    return 1
}

PollChromeDebugApproval() {
    Critical
    AdvanceChromeDebugApproval(DllCall("GetTickCount64", "Int64"), Func("FindChromeDebugDialog")
        , Func("IsChromeDebugDialog"), Func("ApproveChromeRemoteDebugging"))
}

AdvanceChromeDebugApproval(now, findDialog, isDialog, approve) {
    global ChromeDebugApproval
    static readinessWindow := 2000, retryDelay := 450
    chromePid := ChromeDebugApproval.chromePid
    if (!chromePid || now >= ChromeDebugApproval.expiresAt) {
        StopChromeDebugApproval()
        return
    }
    hwnd := ChromeDebugApproval.pendingHwnd
    if (!hwnd) {
        hwnd := findDialog.Call(chromePid)
        if (hwnd < 0) {
            StopChromeDebugApproval()
        } else if (hwnd) {
            ; Chrome ignores clicks immediately after opening its dialog.
            ChromeDebugApproval.pendingHwnd := hwnd
            ChromeDebugApproval.invokeAfter := now + DllCall("GetDoubleClickTime", "UInt") + 75
            ChromeDebugApproval.expiresAt := ChromeDebugApproval.invokeAfter + readinessWindow
        }
        return
    }
    if !isDialog.Call(hwnd, chromePid) {
        StopChromeDebugApproval()
        return
    }
    if (now < ChromeDebugApproval.invokeAfter || !approve.Call(hwnd, chromePid))
        return
    ChromeDebugApproval.invokeCount += 1
    ChromeDebugApproval.invokeAfter := now + retryDelay
    if (ChromeDebugApproval.invokeCount >= 2)
        StopChromeDebugApproval()
}

StopChromeDebugApproval() {
    global ChromeDebugApproval
    SetTimer, PollChromeDebugApproval, Off
    if ChromeDebugApproval.showTip
        TrayTip
    ChromeDebugApproval.chromePid := 0
    ChromeDebugApproval.pendingHwnd := 0
    ChromeDebugApproval.invokeAfter := 0
    ChromeDebugApproval.invokeCount := 0
    ChromeDebugApproval.expiresAt := 0
    ChromeDebugApproval.showTip := false
}

ReleaseChromeDebugApproval(exitReason, exitCode) {
    OnMessage(0x004A, Func("ReceiveCodexChromeDebugSignal"), 0)
    StopChromeDebugApproval()
}

FindChromeDebugDialog(chromePid) {
    WinGet, chromeWindows, List, ahk_pid %chromePid% ahk_class Chrome_WidgetWin_1 ahk_exe chrome.exe
    match := 0
    Loop, %chromeWindows% {
        hwnd := chromeWindows%A_Index%
        if !IsChromeDebugDialog(hwnd, chromePid)
            continue
        if match
            return -1
        match := hwnd
    }
    return match
}

GetActiveChromeDebugDialog() {
    hwnd := WinActive("ahk_class Chrome_WidgetWin_1 ahk_exe chrome.exe")
    return IsChromeDebugDialog(hwnd) ? hwnd : 0
}

IsChromeDebugDialog(hwnd, expectedPid := 0) {
    if (!hwnd || !WinExist("ahk_id " hwnd " ahk_class Chrome_WidgetWin_1 ahk_exe chrome.exe")
        || !DllCall("IsWindowVisible", "Ptr", hwnd))
        return false
    WinGetTitle, title, ahk_id %hwnd%
    if !(title == "Allow remote debugging?")
        return false
    WinGet, dialogPid, PID, ahk_id %hwnd%
    if (!dialogPid || (expectedPid && dialogPid != expectedPid))
        return false

    ; The browser's native modal has an owning Chrome window.
    owner := DllCall("GetWindow", "Ptr", hwnd, "UInt", 4, "Ptr")  ; GW_OWNER
    return owner && WinExist("ahk_id " owner " ahk_pid " dialogPid " ahk_class Chrome_WidgetWin_1 ahk_exe chrome.exe")
}

ApproveChromeRemoteDebugging(armedHwnd := 0, expectedPid := 0) {
    static automation := 0
    hwnd := armedHwnd ? armedHwnd : GetActiveChromeDebugDialog()
    if (!hwnd || (armedHwnd && !IsChromeDebugDialog(hwnd, expectedPid)))
        return

    try {
        if !automation
            automation := ComObjCreate("{FF48DBA4-60EF-4201-AA87-54103EEF594E}", "{30CBE57D-D9D0-452A-AB13-7AC5AC4825EE}")

        ; UI Automation queries stay within the verified native modal.
        if (DllCall(ChromeUIAMethod(automation, 6), "Ptr", automation, "Ptr", hwnd, "Ptr*", root, "Int") < 0 || !root)
            return
        dialog := ComObject(13, root, 1)  ; Own the returned IUnknown reference.
        if (DllCall(ChromeUIAMethod(automation, 18), "Ptr", automation, "Ptr*", view, "Int") < 0 || !view)
            return
        condition := ComObject(13, view, 1)  ; ControlViewCondition
        if (DllCall(ChromeUIAMethod(root, 6), "Ptr", ComObjValue(dialog), "Int", 4, "Ptr", ComObjValue(condition), "Ptr*", found, "Int") < 0 || !found)
            return
        elements := ComObject(13, found, 1)  ; FindAll(TreeScope_Descendants)

        if (DllCall(ChromeUIAMethod(found, 3), "Ptr", ComObjValue(elements), "Int*", count, "Int") < 0)
            return
        Loop, %count% {
            if (DllCall(ChromeUIAMethod(found, 4), "Ptr", found, "Int", A_Index - 1, "Ptr*", item, "Int") < 0 || !item)
                continue
            element := ComObject(13, item, 1)
            if (DllCall(ChromeUIAMethod(item, 21), "Ptr", ComObjValue(element), "Int*", type, "Int") < 0 || type != 50000)  ; Button
                continue
            if (DllCall(ChromeUIAMethod(item, 23), "Ptr", item, "Ptr*", nameBstr, "Int") < 0 || !nameBstr)
                continue
            name := StrGet(nameBstr, "UTF-16")
            DllCall("OleAut32\SysFreeString", "Ptr", nameBstr)
            if !(name == "Allow")
                continue
            if (DllCall(ChromeUIAMethod(item, 28), "Ptr", item, "Int*", enabled, "Int") < 0 || !enabled)
                return
            if (DllCall(ChromeUIAMethod(item, 38), "Ptr", item, "Int*", offscreen, "Int") < 0 || offscreen)
                return
            if (DllCall(ChromeUIAMethod(item, 16), "Ptr", item, "Int", 10000, "Ptr*", pattern, "Int") < 0 || !pattern)
                return
            invoke := ComObject(13, pattern, 1)  ; Invoke pattern
            if (armedHwnd ? IsChromeDebugDialog(hwnd, expectedPid) : GetActiveChromeDebugDialog() = hwnd)
                return DllCall(ChromeUIAMethod(pattern, 3), "Ptr", ComObjValue(invoke), "Int") >= 0
            return false
        }
    } catch {
        return
    }
}

ChromeUIAMethod(interface, slot) {
    return NumGet(NumGet(interface + 0, "Ptr") + slot * A_PtrSize, "Ptr")
}
