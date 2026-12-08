#NoEnv  ; Recommended for performance and compatibility with future AutoHotkey releases.
; #Warn  ; Enable warnings to assist with detecting common errors.
SendMode Event  ; Recommended for new scripts due to its superior speed and reliability.
SetWorkingDir %A_ScriptDir%  ; Ensures a consistent starting directory.
setkeydelay 70
WindowSnapPercent := 0.75  ; Width used by Alt+1 (left) and Alt+2 (right).

Menu, Tray, Add, Show TypeClipboard Hotkeys, ShowTypeClipboardHotkeysMenu
Menu, Tray, Tip, F1: Codex skills | F2: snip | F3: backticks | F4: audio+screenshot | F6: SkedPal / last app
SetTimer, ShowFKeyStartupReminder, -700
FKeyReminderHwnd := ""
FKeyReminderDim := 145
FKeyReminderBright := 235
LastNonSkedPalHwnd := 0
LastSkedPalToggleSource := ""
FKeyReminderShort := "F1 Codex skills   |   F2 snip   |   F3 backticks   |   F4 audio+screenshot   |   F6 SkedPal / last app"
FKeyReminderLong := "F1 or Shift+right-click = pick a Codex skill`nShift+F1 = Chrome log/print helper; fallback Ctrl+Shift+'`nF2 = Windows screenshot snip`nF3 = wrap selection in backticks; Splunk sends Ctrl+Shift+C`nF4 = Ctrl+Shift+Enter audio+screenshot`nF6 = switch SkedPal with the last app or Chrome tab`nCtrl+Shift+F7 = approve or arm one Chrome debugging request"
FKeyReminderTooltipVisible := false
CodexSkillPicker := {}
ChromeDebugApproval := {hook: 0, callback: 0, expiresAt: 0, pendingHwnd: 0}
StartCodexChromeDebugRelay()
OnExit("ReleaseChromeDebugApproval")
StartVirtualGamepadRtToXHelper()

; Disable the physical Copilot key (Win+Shift+F23) and its Win+C fallback.
; F23 alone covers firmware that emits the virtual key without the modifiers.
*#+F23::return
*F23::return
#c::return

^`::GoTo, CMD

ShowFKeyStartupReminder:
    ShowFKeyReminder()
return

HideFKeyStartupReminder:
    Gui, FKeyReminder:Destroy
    SetTimer, WatchFKeyReminderHover, Off
    ToolTip,,,, 19
    FKeyReminderHwnd := ""
    FKeyReminderTooltipVisible := false
return

FKeyReminderGuiClose:
    Gui, FKeyReminder:Destroy
    SetTimer, WatchFKeyReminderHover, Off
    ToolTip,,,, 19
    FKeyReminderHwnd := ""
    FKeyReminderTooltipVisible := false
return

ShowTypeClipboardHotkeysMenu:
    ShowTypeClipboardHotkeys()
return

CMD:
; Send {Raw}%Clipboard%
vText := Clipboard
Clipboard := vText
Loop Parse, vText, % "`n", % "`r"
{
    Send, % "{Text}" A_LoopField
    Send, % "+{Enter}"
}

Send, ^a
Send, +{Tab}
Send, {Right}
return

; F1 and Shift+right-click open the skill picker.
$F1::
    ShowCodexSkillPicker()
    KeyWait, F1
return

#If !IsDesktopOrShellWindow(WinExist("A"))
+RButton::
    KeyWait, RButton
    ShowCodexSkillPicker()
return
#If

#If IsCodexSkillPickerSelectionActive()
$Enter::
$NumpadEnter::InsertCodexSkill()
#If

+F1::
    SendMode Input  ; faster input
    isJavascript := true   ; set true for JS, false for Python

    if WinActive("ahk_exe chrome.exe")
    {
        ; Get the active tab's window title (e.g., "Two Sum - LeetCode - Google Chrome")
        WinGetTitle, winTitle, A

        ; Common: copy current selection
        Clipboard := ""
        Send, ^c
        ClipWait, 0.05

        ; Move to end and add a new line
        Send, {End}
        Send, {Enter}

        ; If this is a LeetCode tab, use Python print; otherwise use console.log
        if InStr(winTitle, "LeetCode")
        {
            if (isJavascript)
            {
                SendInput, console.log("%clipboard%:", %clipboard%);
            }
            else
            {
                SendInput, print("%clipboard%:", %clipboard%)
            }
        }
        else
        {
            ; Default elsewhere
            SendInput, console.log("%clipboard%:", %clipboard%);
        }

        ; Your extra chord
        Send, ^!f
    }
    else
    {
        ; Not Chrome: your original fallback
        Send, ^+`'
    }

    SendMode Event  ; back to default
return


F2::
    SendShortcut("#+s")  ; Simulate Win + Shift + S
    return

F3::
{
    SendMode Input
    WinGetActiveTitle, activeTitle

    ; Splunk uses Ctrl+Shift+C for the desired formatting action.
    if InStr(activeTitle, "Splunk")
    {
        Send ^+c          ; Send Ctrl+Shift+C as-is
        Sleep, 100        ; Short delay to allow send
        return
    }

    Clipboard := ""
    Send ^c
    ClipWait, 0.5
    if (Clipboard = "")
        return

    text := Clipboard
    Clipboard := Chr(96) . text . Chr(96)  ; Wrap with backticks
    Sleep, 100
    Send ^v
    return
}

F4::SendShortcut("^+{Enter}")  ; Ctrl+Shift+Enter (audio+screenshot)

F6::
    ; Chrome's SkedPal command retains the most recently used page and closes duplicates.
    ToggleSkedPal()
return

$^+F7::
    HandleChromeDebugShortcut()
    KeyWait, F7
return

F19::DllCall("LockWorkStation")  ; F19 locks the screen







; Only intercept a confirmed title-bar close click. All other clicks stay native.
#If (MinimizeOnCloseHwnd := GetMinimizeOnCloseTarget())
LButton::WinMinimize, ahk_id %MinimizeOnCloseHwnd%
#If

GetMinimizeOnCloseTarget() {
    global CodexSkillPicker
    static ownPid := DllCall("GetCurrentProcessId", "UInt")

    picker := CodexSkillPicker.window
    if (WinActive("ahk_exe notepad.exe") || (picker && WinActive("ahk_id " picker)))
        return 0

    CoordMode, Mouse, Screen
    MouseGetPos, mouseX, mouseY, hwnd
    if (!hwnd)
        return 0
    WinGet, windowPid, PID, ahk_id %hwnd%
    if (windowPid = ownPid)
        return 0
    WinGetClass, windowClass, ahk_id %hwnd%
    if windowClass in BaseBar,#32768,Shell_TrayWnd,WorkerW,Progman,DV2ControlHost
        return 0

    ; WM_NCHITTEST takes two signed 16-bit screen coordinates.
    point := (mouseX & 0xFFFF) | ((mouseY & 0xFFFF) << 16)
    ; SMTO_BLOCK | SMTO_ABORTIFHUNG bounds the wait on other windows.
    answered := DllCall("SendMessageTimeoutW", "Ptr", hwnd, "UInt", 0x84, "Ptr", 0
        , "Ptr", point, "UInt", 0x3, "UInt", 50, "PtrP", hitTest, "Ptr")
    return (answered && hitTest = 20) ? hwnd : 0  ; HTCLOSE
}

; Keep Notepad's editing shortcuts and suppress Alt menu hints in its editor.
#If WinActive("ahk_exe notepad.exe")
~*LAlt::MaskNotepadAltMenu()
~*RAlt::MaskNotepadAltMenu()
*!a::SendNotepadShortcut("a")
*!c::SendNotepadShortcut("c")
*!f::SendNotepadShortcut("f")
*!v::SendNotepadShortcut("v")
*!x::SendNotepadShortcut("x")
*!y::SendNotepadShortcut("y")
*!z::SendNotepadShortcut("z")
#If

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
    if (ChromeDebugApproval.pendingHwnd || IsChromeDebugApprovalArmed())
        return 0
    StopChromeDebugApproval()
    return ArmChromeDebugApproval(chromePid) ? 1 : 0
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
    return ChromeDebugApproval.hook && (DllCall("GetTickCount64", "Int64") < ChromeDebugApproval.expiresAt)
}

ArmChromeDebugApproval(chromePid, showTip := false) {
    global ChromeDebugApproval
    static armWindowSeconds := 3
    if (!chromePid || !WinExist("ahk_pid " chromePid " ahk_class Chrome_WidgetWin_1 ahk_exe chrome.exe"))
        return false
    if !ChromeDebugApproval.callback
        ChromeDebugApproval.callback := RegisterCallback("OnChromeDebugWindowShown", "", 7)
    if !ChromeDebugApproval.callback
        return false

    ChromeDebugApproval.expiresAt := DllCall("GetTickCount64", "Int64") + armWindowSeconds * 1000
    ; Listen for a native window being shown by this Chrome process.
    ChromeDebugApproval.hook := DllCall("SetWinEventHook", "UInt", 0x8002, "UInt", 0x8002, "Ptr", 0
        , "Ptr", ChromeDebugApproval.callback, "UInt", chromePid, "UInt", 0, "UInt", 2, "Ptr")
    if (ChromeDebugApproval.hook && showTip)
        TrayTip, Chrome debugging, % "Armed for one request for " armWindowSeconds " seconds.", 2, 17
    return !!ChromeDebugApproval.hook
}

OnChromeDebugWindowShown(hook, event, hwnd, objectId, childId, threadId, eventTime) {
    global ChromeDebugApproval
    Critical
    if (hook != ChromeDebugApproval.hook)
        return
    if (DllCall("GetTickCount64", "Int64") >= ChromeDebugApproval.expiresAt) {
        StopChromeDebugApproval()
        return
    }
    if (objectId != 0 || childId != 0 || !IsChromeDebugDialog(hwnd))
        return

    StopChromeDebugApproval()
    ChromeDebugApproval.pendingHwnd := hwnd
    ; Chrome guards against clicks immediately after opening a dialog.
    delay := -(DllCall("GetDoubleClickTime", "UInt") + 75)
    SetTimer, FinishChromeDebugApproval, %delay%
}

FinishChromeDebugApproval() {
    global ChromeDebugApproval
    Critical
    hwnd := ChromeDebugApproval.pendingHwnd
    StopChromeDebugApproval()
    if (hwnd)
        ApproveChromeRemoteDebugging(hwnd)
}

StopChromeDebugApproval() {
    global ChromeDebugApproval
    SetTimer, FinishChromeDebugApproval, Off
    ChromeDebugApproval.pendingHwnd := 0
    if (ChromeDebugApproval.hook) {
        DllCall("UnhookWinEvent", "Ptr", ChromeDebugApproval.hook)
        ChromeDebugApproval.hook := 0
        TrayTip
    }
}

ReleaseChromeDebugApproval(exitReason, exitCode) {
    global ChromeDebugApproval
    OnMessage(0x004A, Func("ReceiveCodexChromeDebugSignal"), 0)
    StopChromeDebugApproval()
    if ChromeDebugApproval.callback
        DllCall("GlobalFree", "Ptr", ChromeDebugApproval.callback, "Ptr")
}

GetActiveChromeDebugDialog() {
    hwnd := WinActive("ahk_class Chrome_WidgetWin_1 ahk_exe chrome.exe")
    return IsChromeDebugDialog(hwnd) ? hwnd : 0
}

IsChromeDebugDialog(hwnd) {
    if (!hwnd || !WinExist("ahk_id " hwnd " ahk_class Chrome_WidgetWin_1 ahk_exe chrome.exe")
        || !DllCall("IsWindowVisible", "Ptr", hwnd))
        return false
    WinGetTitle, title, ahk_id %hwnd%
    if !(title == "Allow remote debugging?")
        return false

    ; The browser's native modal has an owning Chrome window.
    owner := DllCall("GetWindow", "Ptr", hwnd, "UInt", 4, "Ptr")  ; GW_OWNER
    return owner && WinExist("ahk_id " owner " ahk_class Chrome_WidgetWin_1 ahk_exe chrome.exe")
}

ApproveChromeRemoteDebugging(armedHwnd := 0) {
    static automation := 0
    hwnd := armedHwnd ? armedHwnd : GetActiveChromeDebugDialog()
    if (!hwnd || (armedHwnd && !IsChromeDebugDialog(hwnd)))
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
            if (armedHwnd ? IsChromeDebugDialog(hwnd) : GetActiveChromeDebugDialog() = hwnd)
                DllCall(ChromeUIAMethod(pattern, 3), "Ptr", ComObjValue(invoke), "Int")
            return
        }
    } catch {
        return
    }
}

ChromeUIAMethod(interface, slot) {
    return NumGet(NumGet(interface + 0, "Ptr") + slot * A_PtrSize, "Ptr")
}

MaskNotepadAltMenu() {
    target := WinActive("ahk_exe notepad.exe")
    if !target
        return
    ControlGetFocus, focusedControl, ahk_id %target%
    ; Pass Alt through for shortcuts and use an unassigned key to prevent KeyTips.
    if RegExMatch(focusedControl, "i)^(Edit|RichEditD2DPT)\d+$")
        SendInput, {Blind}{vkE8}
}

SendNotepadShortcut(key := "") {
    static pending := "", target := 0, focusedControl := ""

    activeWindow := WinActive("ahk_exe notepad.exe")
    if activeWindow
        ControlGetFocus, currentControl, ahk_id %activeWindow%

    if (!activeWindow || activeWindow != target || currentControl != focusedControl) {
        pending := ""
        target := activeWindow
        focusedControl := currentControl
    }

    ; Preserve the order of shortcuts pressed during the same Alt hold.
    if (key != "" && target)
        pending .= "^" key

    if (pending != "" && (GetKeyState("Alt") || GetKeyState("Alt", "P"))) {
        SetTimer, SendNotepadShortcut, 10
        return
    }

    SetTimer, SendNotepadShortcut, Off
    if (pending != "") {
        shortcuts := pending
        pending := ""
        SendInput, %shortcuts%
    }
}

SendShortcut(keys) {
    ; Keep the keyboard hook active and skip the delay used for typing clipboard text.
    SetKeyDelay, -1, -1
    SendEvent, %keys%
}

SendSelectAll() {
    ; Restore held modifiers so another A tap while holding Alt is still a hotkey.
    release := ""
    restore := ""
    for _, modifier in ["LAlt", "RAlt", "LShift", "RShift", "LWin", "RWin"] {
        if GetKeyState(modifier) {
            release .= "{" modifier " up}"
            restore .= "{" modifier " down}"
        }
    }
    ctrlDown := GetKeyState("Ctrl") ? "" : "{LCtrl down}"
    ctrlUp := ctrlDown != "" ? "{LCtrl up}" : ""
    SendInput, % "{Blind}" ctrlDown release "a" restore ctrlUp
}

; Alt/Ctrl remaps.
*!t::SendShortcut("^t")  ; Alt+T ? Ctrl+T (Open new tab)
*!w::SendShortcut("^w")  ; Alt+W ? Ctrl+W (Close tab)
*!c::SendShortcut("^c")  ; Alt+C ? Ctrl+C (Copy)
*!v::SendShortcut("^v")  ; Alt+V ? Ctrl+V (Paste)
*!x::SendShortcut("^x")  ; Alt+X ? Ctrl+X (Cut)
*!f::SendShortcut("^f")  ; Alt+F ? Ctrl+F (Find)
*!z::SendShortcut("^z")  ; Alt+Z ? Ctrl+Z (Undo)
*!a::SendSelectAll()  ; Alt+A ? Ctrl+A (Select All)
!Up::Send, ^{Up} ; Alt + Up ? Ctrl + Up
!Down::Send, ^{Down} ; Alt + Down ? Ctrl + Down


!s::
    WinGetTitle, title, A

    if InStr(title, "leetcode")
    {
        Send, ^s
        Sleep, 30
        Send, ^!f
        Sleep, 50
        Click
    }
    else
    {
        Send, ^s
    }
return



*!p::SendShortcut("^p")  ; Alt+P ? Ctrl+P (Print)
*!y::SendShortcut("^y")  ; Alt+Y ? Ctrl+Y (Redo)
*!n::SendShortcut("^n")  ; Alt+N ? Ctrl+N (New file/tab)
*!o::SendShortcut("^o")  ; Alt+O ? Ctrl+O (Open file)
$!r::RefreshPage(false)
$!+r::RefreshPage(true)

RefreshPage(hardReload) {
    refreshWindow := WinExist("A")
    ; Let the physical keys come up before sending either reload shortcut.
    KeyWait, r
    KeyWait, Alt
    KeyWait, Shift
    if (!WinActive("ahk_id " refreshWindow) || GetKeyState("Alt", "P") || GetKeyState("Shift", "P")
        || GetKeyState("Ctrl", "P") || GetKeyState("LWin", "P") || GetKeyState("RWin", "P"))
        return
    SendInput, % hardReload ? "^+r" : "{F5}"
}
*!l::SendShortcut("^l")  ; Alt+L ? Ctrl+L (Focus address bar in browser)
*!d::SendShortcut("^d")  ; Alt+D ? Ctrl+D (Bookmark page)
*!e::SendShortcut("^e")  ; Alt+E ? Ctrl+E (Search in some applications)
*!b::SendShortcut("^b")  ; Alt+B ? Ctrl+B (Bold in text editors)
*!u::SendShortcut("^u")  ; Alt+U ? Ctrl+U (Underline in text editors)
*!i::SendShortcut("^i")  ; Alt+I ? Ctrl+I (Italic in text editors)
*!/::SendShortcut("^/")  ; Alt+/ ? Ctrl+/ (Comment in code editors)

*!'::
Send, ^!f       ; Ctrl + Alt + F
Send, ^'        ; Ctrl + '
;Send, !+f       ; Alt + Shift + F

return

; ^+c::Send, !+c  ; Ctrl+Shift+C ? Alt+Shift+C

*!q::
    WinGet, proc, ProcessName, A
    if (proc = "friday.exe")
    {
        ; Kill friday.exe directly
        Process, Close, friday.exe
        return
    }
    ; Default: close the active window
    WinClose, A
return


*!+t::SendShortcut("^+t")  ; Alt+Shift+T ? Ctrl+Shift+T (Reopen closed tab)
*!+n::SendShortcut("^+n")  ; Alt+Shift+N ? Ctrl+Shift+N (New incognito window/private window)
*!+p::SendShortcut("^+p")  ; Alt+Shift+P ? Ctrl+Shift+P (Private browsing in some browsers)
*!+s::SendShortcut("^+s")  ; Alt+Shift+S ? Ctrl+Shift+S (Save As)
*!+esc::SendShortcut("^+esc")  ; Alt+Shift+Esc ? Ctrl+Shift+Esc (Open Task Manager)
*!+del::SendShortcut("^+del")  ; Alt+Shift+Del ? Ctrl+Shift+Del (Clear browsing data)
; Keep Alt+Shift+Tab native: it is Windows' reverse task switcher.  Remapping it
; while its modifiers are held can leave Alt or Shift logically down afterward.
*!+l::SendShortcut("^+l")  ; Alt+Shift+L ? Ctrl+Shift+L (Lock screen on some systems)
*!+o::SendShortcut("^+o")  ; Alt+Shift+O ? Ctrl+Shift+O (Open bookmarks in Chrome)
*!+d::SendShortcut("^+d")  ; Alt+Shift+D ? Ctrl+Shift+D

!WheelUp::Send, ^{WheelUp}  ; Alt + Scroll Up -> Ctrl + Scroll Up (Zoom In)
!WheelDown::Send, ^{WheelDown}  ; Alt + Scroll Down -> Ctrl + Scroll Down (Zoom Out)

*!1::
    MoveActiveWindowToConfiguredSide("left")
return

*!2::
    MoveActiveWindowToConfiguredSide("right")
return

*!3::
    MoveActiveWindowToLeft50Percent()
return

*!4::
    MoveActiveWindowToRight50Percent()
return

; F16 ? Ctrl+Shift+S
F16::SendShortcut("^+s")

; F17 ? Ctrl+\ 
F17::Send, ^\

; F18 ? Ctrl plus Shift plus E
F18::SendShortcut("^+e")

#If WinActive("ahk_exe WindowsTerminal.exe") || WinActive("ahk_exe powershell.exe") || WinActive("ahk_exe pwsh.exe")

!+v::SendShortcut("!v")  ; Alt+Shift+V ? Alt+V for PowerShell image paste

#If

#If WinExist("ahk_exe PhantomLens.exe")

+Up::SendShortcut("!{Up}")
+Down::SendShortcut("!{Down}")

;!+q::
    ;MsgBox, 4, Confirm, Closing PhantomLens?
    ;IfMsgBox, Yes
    ;{
        ;WinClose, ahk_exe PhantomLens.exe
    ;}
;return

#If



#Include %A_LineFile%\..\CodexSkillSections.ahk
#Include %A_LineFile%\..\CodexSkillAliases.ahk
#Include %A_LineFile%\..\CodexSkillColorText.ahk
#Include %A_LineFile%\..\CodexSkillTabDrag.ahk
#Include %A_LineFile%\..\CodexSkillSettingsTabs.ahk

ShowCodexSkillPicker() {
    global CodexSkillPicker

    if (CodexSkillPicker.interacting)
        return
    if (CodexSkillPicker.settings) {
        WinActivate, % "ahk_id " CodexSkillPicker.settings.window
        return
    }
    target := WinExist("A")
    if (target = CodexSkillPicker.window) {
        CloseCodexSkillPicker()
        return
    }
    if (!target || IsDesktopOrShellWindow(target))
        return

    CoordMode, Mouse, Screen
    MouseGetPos, mouseX, mouseY
    ControlGetFocus, targetControl, ahk_id %target%
    ControlGet, targetControlHwnd, Hwnd,, %targetControl%, ahk_id %target%

    settingsPath := A_ScriptDir "\TypeClipboard-skills.ini"

    DestroyCodexSkillPicker()
    Gui, CodexSkillPicker:+AlwaysOnTop +ToolWindow -Caption +Border +E0x80000 +LabelCodexSkillPicker +Hwndwindow
    Gui, CodexSkillPicker:Margin, 6, 6
    Gui, CodexSkillPicker:Color, 2D323A, 262B32
    Gui, CodexSkillPicker:Font, s9 cE5ECF4, Segoe UI
    ; Register raw Button controls so AutoHotkey leaves BS_OWNERDRAW in place.
    Gui, CodexSkillPicker:Add, Custom, ClassButton +TabStop +0xB xm ym w61 h24 hwndallTab gShowAllCodexSkills, All skills
    Gui, CodexSkillPicker:Add, Custom, ClassButton +TabStop +0xB x+2 yp w24 h24 hwndaddTab gAddCodexSkillSection, Add tab
    Gui, CodexSkillPicker:Add, Edit, x+5 yp w109 h24 -E0x200 +Border hwndsearch gFilterCodexSkillView
    Gui, CodexSkillPicker:Font, s11, Segoe MDL2 Assets
    Gui, CodexSkillPicker:Add, Custom, ClassButton +TabStop +0xB x+3 yp w25 h24 hwndsettingsButton gShowCodexSkillSettings, Settings
    Gui, CodexSkillPicker:Font, s10, Segoe UI
    Gui, CodexSkillPicker:Add, ListBox, xm y+4 w344 h23 -E0x200 -Border +0x150 AltSubmit hwndlist gSelectCodexSkillPickerRow

    sections := LoadCodexSkillSections(settingsPath)
    skills := GetInstalledCodexSkillNames()
    CodexSkillPicker := {gui: "CodexSkillPicker", window: window, target: target, targetControl: targetControlHwnd
        , mouseX: mouseX, mouseY: mouseY, search: search, list: list, activeSection: sections.Length() ? 1 : 0
        , allTab: allTab, addTab: addTab, settingsButton: settingsButton, tabButtons: [], tabIndices: {}
        , icons: Object(addTab, "+", settingsButton, Chr(0xE713)), clientWidth: 356
        , settingsPath: settingsPath, sections: sections, autoEnter: LoadCodexSkillAutoEnter(settingsPath)
        , skills: skills, aliases: LoadCodexSkillAliases(settingsPath, skills), visible: []}
    ApplyCodexSkillPickerTheme(CodexSkillPicker)
    OnMessage(0x002B, Func("DrawCodexSkillPickerItem"))
    OnMessage(0x0084, Func("OnCodexSkillSettingsHitTest"))
    OnMessage(0x0115, Func("OnCodexSkillPickerMouse"))
    OnMessage(0x0200, Func("OnCodexSkillPickerMouse"))
    OnMessage(0x0202, Func("OnCodexSkillPickerClick"))
    OnMessage(0x0205, Func("OnCodexSkillPickerClick"))
    OnMessage(0x020A, Func("OnCodexSkillPickerMouse"))
    OnMessage(0x02A1, Func("OnCodexSkillPickerMouse"))
    OnMessage(0x02A3, Func("OnCodexSkillPickerMouse"))
    OnMessage(0x0006, Func("OnCodexSkillPickerActivation"))
    LayoutCodexSkillPickerTabs(CodexSkillPicker)
    RefreshCodexSkillPicker()
    ShowCodexSkillPickerWindow(CodexSkillPicker)
}

ShowCodexSkillPickerWindow(picker, keepPosition := false) {
    window := picker.window
    picker.shownSize := GetCodexSkillPickerSize(picker)
    Gui, CodexSkillPicker:Show, % "Hide " picker.shownSize, Codex Skills
    position := GetCodexSkillPickerPosition(window, picker.mouseX, picker.mouseY, keepPosition ? window : 0)
    ; Keep the layered window transparent until its child controls are focused and painted.
    DllCall("SetLayeredWindowAttributes", "Ptr", window, "UInt", 0, "UChar", 0, "UInt", 2)  ; LWA_ALPHA
    picker.shown := true
    Gui, CodexSkillPicker:Show, %position%, Codex Skills
    GuiControl, CodexSkillPicker:Focus, % picker.list
    DllCall("RedrawWindow", "Ptr", window, "Ptr", 0, "Ptr", 0, "UInt", 0x181)  ; RDW_INVALIDATE | RDW_ALLCHILDREN | RDW_UPDATENOW
    if (!DllCall("SetLayeredWindowAttributes", "Ptr", window, "UInt", 0, "UChar", 255, "UInt", 2))
        WinSet, Transparent, Off, ahk_id %window%
}

LayoutCodexSkillPickerTabs(picker) {
    margin := 6
    gap := 3
    right := picker.clientWidth - margin
    x := margin
    y := margin
    picker.buttons := [picker.allTab, picker.addTab, picker.settingsButton]
    LayoutCodexSkillTabs(picker, picker.sections, margin, right, x, y)

    ; Keep All skills, Add tab, search and settings together when the tabs wrap.
    if (x + 61 + 24 + 109 + 25 + 3 * gap > right) {
        x := margin
        y += 27
    }
    for _, control in [picker.allTab, picker.addTab, picker.search, picker.settingsButton] {
        GuiControl, CodexSkillPicker:MoveDraw, %control%, % "x" x " y" y
        GuiControlGet, bounds, CodexSkillPicker:Pos, %control%
        x += boundsW + gap
    }
    picker.listTop := y + 28
    GuiControl, CodexSkillPicker:Move, % picker.list, % "y" picker.listTop
}

LayoutCodexSkillTabs(view, sections, left, right, ByRef x, ByRef y) {
    ClearCodexSkillButtonHover(view)
    view.tabIndices := {}
    Gui, % view.gui ":Font", s9 cE5ECF4, Segoe UI
    for index, section in sections {
        tab := view.tabButtons[index]
        if (!tab) {
            Gui, % view.gui ":Add", Custom, ClassButton +TabStop +0xB Hidden x6 y6 w44 h24 hwndtab gSelectCodexSkillPickerTab
            view.tabButtons.Push(tab)
            if (view.gui = "CodexSkillPicker")
                InstallCodexSkillTabDrag(view, tab)
        }
        width := MeasureCodexSkillTab(tab, section.title)
        if (x + width > right) {
            x := left
            y += 27
        }
        view.tabIndices[tab] := index
        view.buttons.Push(tab)
        GuiControl, % view.gui ":", %tab%, % section.title
        GuiControl, % view.gui ":MoveDraw", %tab%, % "x" x " y" y " w" width
        GuiControl, % view.gui ":Show", %tab%
        x += width + 3
    }
    for index, tab in view.tabButtons {
        if (index > sections.Length())
            GuiControl, % view.gui ":Hide", %tab%
    }
}

MeasureCodexSkillTab(control, title) {
    dc := DllCall("GetDC", "Ptr", control, "Ptr")
    font := DllCall("SendMessageW", "Ptr", control, "UInt", 0x0031, "Ptr", 0, "Ptr", 0, "Ptr")  ; WM_GETFONT
    priorFont := DllCall("gdi32\SelectObject", "Ptr", dc, "Ptr", font, "Ptr")
    VarSetCapacity(size, 8, 0)
    DllCall("gdi32\GetTextExtentPoint32W", "Ptr", dc, "WStr", title, "Int", StrLen(title), "Ptr", &size)
    DllCall("gdi32\SelectObject", "Ptr", dc, "Ptr", priorFont)
    DllCall("ReleaseDC", "Ptr", control, "Ptr", dc)
    return Min(136, Max(42, Ceil(NumGet(size, 0, "Int") * 96 / A_ScreenDPI) + 20))
}

GetCodexSkillPickerSize(picker) {
    return "w" picker.clientWidth " h" (picker.listTop + picker.listHeight + 6)
}

IsCodexSkillPickerSelectionActive() {
    global CodexSkillPicker
    picker := CodexSkillPicker
    if (!picker.window || picker.settings || picker.interacting || !WinActive("ahk_id " picker.window))
        return false
    focused := DllCall("GetFocus", "Ptr")
    return focused = picker.list || focused = picker.search
}

OnCodexSkillPickerClick(wParam, point, message, hwnd) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    if (hwnd = picker.hoveredButton || hwnd = picker.settings.hoveredButton)
        ToolTip,,,, 20
    if (hwnd != picker.list || picker.settings || picker.interacting || !WinActive("ahk_id " picker.window))
        return
    skill := picker.visible[GetCodexSkillPickerRowAtPoint(hwnd, point)]
    if (skill = "" || GetCodexSkillDividerId(skill))
        return
    if (message = 0x0205) {
        CoordMode, Mouse, Screen
        MouseGetPos, x, y
        choose := Func("ShowCodexSkillSectionMenu").Bind(picker.window, skill, x, y)
        SetTimer, % choose, -1
    } else {
        insert := Func("InsertCodexSkill").Bind(skill, picker.window)
        SetTimer, % insert, -1
    }
}

GetCodexSkillPickerRowAtPoint(list, point) {
    hit := DllCall("SendMessageW", "Ptr", list, "UInt", 0x1A9, "Ptr", 0, "Ptr", point, "Ptr")  ; LB_ITEMFROMPOINT
    return (hit >> 16) ? 0 : (hit & 0xFFFF) + 1
}

OnCodexSkillSettingsHitTest(wParam, point, message, hwnd) {
    global CodexSkillPicker
    settings := CodexSkillPicker.settings
    if (hwnd != settings.window)
        return

    VarSetCapacity(bounds, 16, 0)
    if (!DllCall("GetWindowRect", "Ptr", settings.titleBar, "Ptr", &bounds))
        return
    x := ((point & 0xFFFF) ^ 0x8000) - 0x8000
    y := (((point >> 16) & 0xFFFF) ^ 0x8000) - 0x8000
    if (x >= NumGet(bounds, 0, "Int") && x < NumGet(bounds, 8, "Int")
        && y >= NumGet(bounds, 4, "Int") && y < NumGet(bounds, 12, "Int"))
        return 2  ; HTCAPTION
}

OnCodexSkillPickerMouse(wParam, lParam, message, hwnd) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    if (picker.tabDrag)
        return
    view := picker.settings ? picker.settings : picker
    if (!view.window)
        return
    if (hwnd = view.list) {
        if (message = 0x0200 && WinActive("ahk_id " view.window)) {  ; WM_MOUSEMOVE
            row := GetCodexSkillPickerRowAtPoint(hwnd, lParam)
            skill := view.visible[row]
            if (skill = "" || (view.gui = "CodexSkillPicker" && GetCodexSkillDividerId(skill)))
                row := 0
            if (!view.trackingRows || view.hoveredRow != row) {
                if (view.trackingRows) {
                    ToolTip,,,, 20
                    TrackCodexSkillMouse(hwnd, 0x80000001)  ; TME_CANCEL | TME_HOVER
                }
                TrackCodexSkillMouse(hwnd, IsCodexSkillAutoEnterEnabled(picker, skill) ? 0x3 : 0x2)
                view.trackingRows := true
            }
            SetCodexSkillPickerHoverRow(view, row)
        } else if (message = 0x02A1 && WinActive("ahk_id " view.window)) {  ; WM_MOUSEHOVER
            if (IsCodexSkillAutoEnterEnabled(picker, view.visible[view.hoveredRow]))
                ToolTip, Auto-enter enabled,,, 20
        } else if (message = 0x02A3 || message = 0x0115 || message = 0x020A)  ; Leave, scroll, or wheel
            ClearCodexSkillPickerRowHover(view)
        return
    }
    if (message = 0x0115 || message = 0x020A)
        return
    if (message = 0x02A3) {  ; WM_MOUSELEAVE
        if (hwnd = view.hoveredButton)
            ClearCodexSkillButtonHover(view)
        return
    }
    if (!WinActive("ahk_id " view.window) || !FindCodexSkillIndex(view.buttons, hwnd)
        || !DllCall("IsWindowEnabled", "Ptr", hwnd))
        return
    if (message = 0x02A1) {  ; WM_MOUSEHOVER
        if (hwnd = view.hoveredButton) {
            tooltip := GetCodexSkillButtonLabel(hwnd)
            if (view.tabIndices && view.tabIndices.HasKey(hwnd))
                tooltip .= " (drag to reorder)"
            ToolTip, %tooltip%,,, 20
        }
        return
    }
    if (hwnd = view.hoveredButton)
        return
    ClearCodexSkillButtonHover(view)
    view.hoveredButton := hwnd
    tooltip := view.icons.HasKey(hwnd) || (view.tabIndices && view.tabIndices.HasKey(hwnd))
    TrackCodexSkillMouse(hwnd, tooltip ? 0x3 : 0x2)  ; TME_HOVER | TME_LEAVE
    DllCall("InvalidateRect", "Ptr", hwnd, "Ptr", 0, "Int", 0)
}

SetCodexSkillPickerHoverRow(view, row) {
    if (view.hoveredRow = row)
        return
    view.hoveredRow := row
    DllCall("InvalidateRect", "Ptr", view.list, "Ptr", 0, "Int", 0)
}

ClearCodexSkillPickerRowHover(view) {
    if (view.trackingRows) {
        ToolTip,,,, 20
        TrackCodexSkillMouse(view.list, 0x80000003)  ; TME_CANCEL | TME_HOVER | TME_LEAVE
        view.trackingRows := false
    }
    SetCodexSkillPickerHoverRow(view, 0)
}

ClearCodexSkillButtonHover(view) {
    ToolTip,,,, 20
    if (!view.hoveredButton)
        return
    button := view.hoveredButton
    view.hoveredButton := 0
    TrackCodexSkillMouse(button, 0x80000003)  ; TME_CANCEL | TME_HOVER | TME_LEAVE
    DllCall("InvalidateRect", "Ptr", button, "Ptr", 0, "Int", 0)
}

TrackCodexSkillMouse(control, flags) {
    VarSetCapacity(tracking, 8 + 2 * A_PtrSize, 0)
    NumPut(8 + 2 * A_PtrSize, tracking, 0, "UInt")
    NumPut(flags, tracking, 4, "UInt")
    NumPut(control, tracking, 8, "Ptr")
    NumPut(450, tracking, 8 + A_PtrSize, "UInt")
    DllCall("TrackMouseEvent", "Ptr", &tracking)
}

OnCodexSkillPickerActivation(wParam, lParam, message, hwnd) {
    global CodexSkillPicker
    if (hwnd != CodexSkillPicker.window || CodexSkillPicker.settings || CodexSkillPicker.interacting || (wParam & 0xFFFF))
        return
    dismiss := Func("DismissInactiveCodexSkillPicker").Bind(hwnd)
    SetTimer, % dismiss, -1
}

DismissInactiveCodexSkillPicker(window) {
    global CodexSkillPicker
    if (CodexSkillPicker.window = window && !CodexSkillPicker.settings && !CodexSkillPicker.interacting
        && !WinActive("ahk_id " window))
        DestroyCodexSkillPicker()
}

ResizeCodexSkillView(view) {
    if (view.gui != "CodexSkillPicker")
        return
    height := 23 * Max(1, Min(12, view.visible.Length()))
    if (view.listHeight != height) {
        view.listHeight := height
        GuiControl, % view.gui ":Move", % view.list, % "h" height
    }
    if (!view.shown)
        return
    size := GetCodexSkillPickerSize(view)
    if (view.shownSize != size) {
        view.shownSize := size
        Gui, CodexSkillPicker:Show, % size " NA"
        position := GetCodexSkillPickerPosition(view.window, view.mouseX, view.mouseY, view.window)
        Gui, CodexSkillPicker:Show, % position " NA"
    }
}

GetCodexSkillPickerPosition(window, mouseX, mouseY, anchorWindow := 0) {
    ; MonitorFromPoint takes a POINT by value, containing two signed screen coordinates.
    point := (mouseX & 0xFFFFFFFF) | (mouseY << 32)
    monitor := DllCall("MonitorFromPoint", "Int64", point, "UInt", 2, "Ptr")  ; MONITOR_DEFAULTTONEAREST
    VarSetCapacity(monitorInfo, 40, 0)
    NumPut(40, monitorInfo, 0, "UInt")
    VarSetCapacity(windowRect, 16, 0)
    if (!monitor || !DllCall("GetMonitorInfoW", "Ptr", monitor, "Ptr", &monitorInfo)
        || !DllCall("GetWindowRect", "Ptr", window, "Ptr", &windowRect))
        return ""

    ; Use the monitor work area so the picker stays clear of taskbars and docked windows.
    left := NumGet(monitorInfo, 20, "Int")
    top := NumGet(monitorInfo, 24, "Int")
    right := NumGet(monitorInfo, 28, "Int")
    bottom := NumGet(monitorInfo, 32, "Int")
    width := NumGet(windowRect, 8, "Int") - NumGet(windowRect, 0, "Int")
    height := NumGet(windowRect, 12, "Int") - NumGet(windowRect, 4, "Int")

    if (anchorWindow) {
        if (anchorWindow != window && !DllCall("GetWindowRect", "Ptr", anchorWindow, "Ptr", &windowRect))
            return ""
        x := NumGet(windowRect, 0, "Int")
        y := NumGet(windowRect, 4, "Int")
    } else {
        gap := Round(6 * A_ScreenDPI / 96)
        x := mouseX + gap
        y := mouseY + gap
        if (x + width > right)
            x := mouseX - gap - width
        if (y + height > bottom)
            y := mouseY - gap - height
    }

    x := Max(left, Min(x, right - width))
    y := Max(top, Min(y, bottom - height))
    return "x" x " y" y
}

ApplyCodexSkillPickerTheme(view) {
    DllCall("dwmapi\DwmSetWindowAttribute", "Ptr", view.window, "UInt", 20, "IntP", 1, "UInt", 4)
    DllCall("dwmapi\DwmSetWindowAttribute", "Ptr", view.window, "UInt", 33, "IntP", 3, "UInt", 4)
    DllCall("dwmapi\DwmSetWindowAttribute", "Ptr", view.window, "UInt", 34, "UIntP", 0x524943, "UInt", 4)
    DllCall("dwmapi\DwmSetWindowAttribute", "Ptr", view.window, "UInt", 35, "UIntP", 0x3A322D, "UInt", 4)
    DllCall("dwmapi\DwmSetWindowAttribute", "Ptr", view.window, "UInt", 36, "UIntP", 0xF4ECE5, "UInt", 4)
    DllCall("uxtheme\SetWindowTheme", "Ptr", view.search, "WStr", "DarkMode_CFD", "Ptr", 0)
    DllCall("uxtheme\SetWindowTheme", "Ptr", view.list, "WStr", "DarkMode_Explorer", "Ptr", 0)
    editPadding := Round(6 * A_ScreenDPI / 96)
    DllCall("SendMessageW", "Ptr", view.search, "UInt", 0xD3, "Ptr", 3, "Ptr", editPadding | (editPadding << 16))
    DllCall("SendMessageW", "Ptr", view.search, "UInt", 0x1501, "Ptr", 0, "WStr", "Search skills")  ; EM_SETCUEBANNER
    SendMessage, 0x1A0, 0, % Round(23 * A_ScreenDPI / 96),, % "ahk_id " view.list  ; LB_SETITEMHEIGHT
}

DrawCodexSkillPickerItem(wParam, drawItem, message, hwnd) {
    Critical
    global CodexSkillPicker
    view := hwnd = CodexSkillPicker.window ? CodexSkillPicker : CodexSkillPicker.settings
    if (hwnd != view.window)
        return

    ; BS_OWNERDRAW buttons and list rows both use DRAWITEMSTRUCT.
    handleOffset := A_PtrSize = 8 ? 24 : 20
    control := NumGet(drawItem + 0, handleOffset, "Ptr")
    state := NumGet(drawItem + 0, 16, "UInt")
    dc := NumGet(drawItem + 0, handleOffset + A_PtrSize, "Ptr")
    rect := drawItem + handleOffset + 2 * A_PtrSize
    controlType := NumGet(drawItem + 0, 0, "UInt")
    if (controlType = 4 && FindCodexSkillIndex(view.buttons, control)) {  ; ODT_BUTTON
        DrawCodexSkillPickerButton(view, control, dc, rect, state)
        return 1
    }
    if (controlType != 2 || control != view.list)  ; ODT_LISTBOX
        return
    index := NumGet(drawItem + 0, 8, "UInt") + 1
    selected := state & 1
    entry := view.visible[index]
    divider := view.gui = "CodexSkillPicker" && GetCodexSkillDividerId(entry)
    label := entry != "" ? GetCodexSkillRowLabel(entry, CodexSkillPicker.aliases)
        : (index = 1 ? view.emptyText : "")
    if (divider && label = "Divider")
        label := ""
    surface := view.gui = "CodexSkillSettings" ? 0x322B26 : 0x3A322D
    hovered := index = view.hoveredRow && entry != "" && !divider
    fill := hovered ? 0x6A5846 : (selected && entry != "" && !divider ? 0x5A4B3D : surface)
    ink := entry = "" || divider ? 0xBDAE9F : 0xF4ECE5
    rightIcon := IsCodexSkillAutoEnterEnabled(CodexSkillPicker, entry) ? GetCodexSkillAutoEnterIcon() : ""
    PaintCodexPickerControl(control, dc, rect, label, fill, ink, surface, divider ? 0 : 8
        , false, divider && label = "", false, rightIcon)
    return 1
}

DrawCodexSkillPickerButton(view, control, dc, rect, state) {
    disabled := state & 0x4
    hovered := !disabled && control = view.hoveredButton
    focused := state & 0x10
    selectedTab := view.activeSection ? view.tabButtons[view.activeSection] : view.allTab
    activeTab := control = selectedTab
    surface := 0x3A322D
    deleting := control = view.deleteButton && !disabled
    settingsAction := control = view.addTab || (view.gui = "CodexSkillSettings" && FindCodexSkillIndex(view.actions, control))
        || control = view.tabOptionsButton || (view.gui = "CodexSkillSettings" && view.icons.HasKey(control))
    restingFill := settingsAction ? (disabled ? 0x413932 : 0x4A4036) : surface
    autoEnterOn := control = view.pressEnterButton && view.pressEnter
    if (autoEnterOn)
        fill := hovered || focused ? 0x88735F : 0x665443
    else
        fill := hovered ? (deleting ? 0x584468 : 0x705B45) : (activeTab || focused ? 0x5A4B3D : restingFill)
    ink := disabled ? 0x999089 : (deleting ? 0xB5B6F1 : 0xF4ECE5)
    label := GetCodexSkillButtonLabel(control)
    caption := view.icons.HasKey(control) ? view.icons[control] : label
    if (control = view.pressEnterButton && !autoEnterOn)
        caption := Chr(0x2298)
    drag := view.tabDrag
    if (drag.moved && control = drag.control)
        fill := restingFill
    headerIcon := control = view.pressEnterButton || control = view.closeButton
    PaintCodexPickerControl(control, dc, rect, caption, fill, ink, surface, 0, focused, false, headerIcon)
}

GetCodexSkillButtonLabel(control) {
    VarSetCapacity(label, 128 * 2, 0)
    DllCall("GetWindowTextW", "Ptr", control, "Ptr", &label, "Int", 128)
    return StrGet(&label, "UTF-16")
}

PaintCodexPickerControl(control, dc, bounds, text, fill, ink, surface, padding, focused := false, line := false
    , centerIcon := false, rightIcon := "") {
    ; COLORREF values use BGR order. Stock brushes and pens need no allocation.
    context := DllCall("gdi32\SaveDC", "Ptr", dc)
    brush := DllCall("gdi32\GetStockObject", "Int", 18, "Ptr")  ; DC_BRUSH
    pen := DllCall("gdi32\GetStockObject", "Int", focused ? 19 : 8, "Ptr")
    DllCall("gdi32\SelectObject", "Ptr", dc, "Ptr", brush, "Ptr")
    DllCall("gdi32\SelectObject", "Ptr", dc, "Ptr", pen, "Ptr")
    DllCall("gdi32\SetDCBrushColor", "Ptr", dc, "UInt", surface)
    DllCall("FillRect", "Ptr", dc, "Ptr", bounds, "Ptr", brush)

    left := NumGet(bounds + 0, 0, "Int")
    top := NumGet(bounds + 0, 4, "Int")
    right := NumGet(bounds + 0, 8, "Int")
    bottom := NumGet(bounds + 0, 12, "Int")
    corner := Round(8 * A_ScreenDPI / 96)
    if (fill != surface) {
        DllCall("gdi32\SetDCBrushColor", "Ptr", dc, "UInt", fill)
        DllCall("gdi32\SetDCPenColor", "Ptr", dc, "UInt", 0xC7D4C2)
        DllCall("gdi32\RoundRect", "Ptr", dc, "Int", left+1, "Int", top+1, "Int", right-1, "Int", bottom-1, "Int", corner, "Int", corner)
    }

    if (line) {
        inset := Round(8 * A_ScreenDPI / 96)
        middle := (top + bottom) // 2
        VarSetCapacity(rule, 16)
        NumPut(left + inset, rule, 0, "Int")
        NumPut(middle, rule, 4, "Int")
        NumPut(right - inset, rule, 8, "Int")
        NumPut(middle + 1, rule, 12, "Int")
        DllCall("gdi32\SetDCBrushColor", "Ptr", dc, "UInt", 0x665749)
        DllCall("FillRect", "Ptr", dc, "Ptr", &rule, "Ptr", brush)
    } else if (text != "") {
        font := DllCall("SendMessageW", "Ptr", control, "UInt", 0x0031, "Ptr", 0, "Ptr", 0, "Ptr")  ; WM_GETFONT
        if (font)
            DllCall("gdi32\SelectObject", "Ptr", dc, "Ptr", font, "Ptr")
        DllCall("gdi32\SetBkMode", "Ptr", dc, "Int", 1)
        DllCall("gdi32\SetTextColor", "Ptr", dc, "UInt", ink)
        if (!centerIcon || !PaintCenteredCodexPickerIcon(dc, text, left, top, right, bottom)) {
            VarSetCapacity(textRect, 16)
            NumPut(top, textRect, 4, "Int")
            NumPut(bottom, textRect, 12, "Int")
            textRight := right - (padding ? Round(6 * A_ScreenDPI / 96) : 0)
            flags := 0x8824  ; DT_END_ELLIPSIS | DT_NOPREFIX | DT_SINGLELINE | DT_VCENTER
            if (rightIcon != "") {
                iconLeft := textRight - Round(18 * A_ScreenDPI / 96)
                if (!PaintCenteredCodexPickerIcon(dc, rightIcon, iconLeft, top, textRight, bottom)) {
                    NumPut(iconLeft, textRect, 0, "Int")
                    NumPut(textRight, textRect, 8, "Int")
                    DllCall("DrawTextW", "Ptr", dc, "WStr", rightIcon, "Int", -1, "Ptr", &textRect, "UInt", flags | 1)
                }
                textRight := iconLeft - Round(6 * A_ScreenDPI / 96)
            }
            NumPut(left + Round(padding * A_ScreenDPI / 96), textRect, 0, "Int")
            NumPut(textRight, textRect, 8, "Int")
            if (!padding || !DrawCodexSkillColorText(dc, &textRect, text, fill, ink)) {
                DllCall("DrawTextW", "Ptr", dc, "WStr", text, "Int", -1, "Ptr", &textRect, "UInt", flags | (padding ? 0 : 1))
            }
        }
    }
    DllCall("gdi32\RestoreDC", "Ptr", dc, "Int", context)
}

PaintCenteredCodexPickerIcon(dc, icon, left, top, right, bottom) {
    VarSetCapacity(metrics, 20, 0)  ; GLYPHMETRICS
    VarSetCapacity(transform, 16, 0)  ; MAT2 identity, with 16.16 fixed-point entries
    NumPut(0x10000, transform, 0, "Int")
    NumPut(0x10000, transform, 12, "Int")
    result := DllCall("gdi32\GetGlyphOutlineW", "Ptr", dc, "UInt", Ord(icon), "UInt", 0  ; GGO_METRICS
        , "Ptr", &metrics, "UInt", 0, "Ptr", 0, "Ptr", &transform, "UInt")
    width := NumGet(metrics, 0, "UInt")
    height := NumGet(metrics, 4, "UInt")
    if (result = 0xFFFFFFFF || !width || !height)
        return false

    ; Place the glyph by its visible bounds relative to its baseline.
    x := left + (right - left - width) // 2 - NumGet(metrics, 8, "Int")
    y := top + (bottom - top - height) // 2 + NumGet(metrics, 12, "Int")
    alignment := DllCall("gdi32\SetTextAlign", "Ptr", dc, "UInt", 24, "UInt")  ; TA_LEFT | TA_BASELINE
    drawn := DllCall("gdi32\TextOutW", "Ptr", dc, "Int", x, "Int", y, "WStr", icon, "Int", 1)
    DllCall("gdi32\SetTextAlign", "Ptr", dc, "UInt", alignment)
    return drawn
}

ShowCodexSkillSettings() {
    global CodexSkillPicker
    picker := CodexSkillPicker
    if (!picker.window || picker.settings)
        return
    owner := picker.window
    Gui, CodexSkillSettings:+Owner%owner% +ToolWindow -Caption +Border +LabelCodexSkillSettings +Hwndwindow
    Gui, CodexSkillSettings:Margin, 12, 12
    Gui, CodexSkillSettings:Color, 2D323A, 262B32
    Gui, CodexSkillSettings:Font, s10 cE5ECF4, Segoe UI
    Gui, CodexSkillSettings:Add, Text, xm ym w316 h30 +0x200 hwndtitleBar, Codex Skills Settings
    Gui, CodexSkillSettings:Font, s11, Segoe UI Symbol
    Gui, CodexSkillSettings:Add, Custom, ClassButton +TabStop +0xB x340 yp w34 h30 hwndpressEnterButton gToggleSelectedCodexSkillAutoEnter, Select a skill to set Auto-enter
    Gui, CodexSkillSettings:Font, s8, Segoe MDL2 Assets
    Gui, CodexSkillSettings:Add, Custom, ClassButton +TabStop +0xB x382 yp w34 h30 hwndcloseButton gCloseCodexSkillSettings, Close settings
    Gui, CodexSkillSettings:Font, s9, Segoe UI
    Gui, CodexSkillSettings:Add, Custom, ClassButton +TabStop +0xB xm y54 w70 h24 hwndallTab gShowAllCodexSkills, All skills
    Gui, CodexSkillSettings:Add, Custom, ClassButton +TabStop +0xB x+3 yp w60 h24 hwndaddTab gAddCodexSkillSection, + Tab
    Gui, CodexSkillSettings:Font, s10, Segoe UI
    Gui, CodexSkillSettings:Add, Edit, xm y+8 w404 h26 -E0x200 +Border hwndsearch gFilterCodexSkillView
    Gui, CodexSkillSettings:Add, Custom, ClassButton +TabStop +0xB x304 yp w112 h26 hwndtabOptionsButton gShowCodexSkillTabOptions, % "Tab options  " Chr(0x25BE)
    Gui, CodexSkillSettings:Add, ListBox, xm y+6 w404 h138 -E0x200 -Border +0x150 AltSubmit hwndlist gUpdateCodexSkillSettingsActions
    Gui, CodexSkillSettings:Add, Custom, ClassButton +TabStop +0xB xm y+10 w92 h30 hwndaddDividerButton gCreateCodexSkillDivider, + Divider
    Gui, CodexSkillSettings:Add, Custom, ClassButton +TabStop +0xB x+6 yp w108 h30 hwndsectionActionButton gManageCodexSkillSection, Add to tab
    Gui, CodexSkillSettings:Add, Custom, ClassButton +TabStop +0xB x+6 yp w90 h30 hwndrenameButton gRenameSelectedCodexSkillEntry, Edit alias
    Gui, CodexSkillSettings:Font, s11, Segoe MDL2 Assets
    Gui, CodexSkillSettings:Add, Custom, ClassButton +TabStop +0xB x+6 yp w28 h30 hwndmoveUpButton gMoveCodexSkillUp, Move up
    Gui, CodexSkillSettings:Add, Custom, ClassButton +TabStop +0xB x+3 yp w28 h30 hwndmoveDownButton gMoveCodexSkillDown, Move down
    Gui, CodexSkillSettings:Add, Custom, ClassButton +TabStop +0xB x+3 yp w28 h30 hwnddeleteButton gRemoveSelectedCodexSkillEntry, Delete skill

    settings := {gui: "CodexSkillSettings", window: window, titleBar: titleBar, search: search, list: list, visible: []
        , activeSection: picker.activeSection, tabButtons: [], tabIndices: {}, allTab: allTab, addTab: addTab
        , tabOptionsButton: tabOptionsButton
        , sectionActionButton: sectionActionButton, moveUpButton: moveUpButton, moveDownButton: moveDownButton
        , deleteButton: deleteButton, addDividerButton: addDividerButton, renameButton: renameButton
        , pressEnterButton: pressEnterButton, closeButton: closeButton
        , actions: [addDividerButton, sectionActionButton, renameButton, moveUpButton, moveDownButton, deleteButton]
        , icons: Object(moveUpButton, Chr(0xE74A), moveDownButton, Chr(0xE74B), deleteButton, Chr(0xE74D)
            , closeButton, Chr(0xE8BB), pressEnterButton, GetCodexSkillAutoEnterIcon())}
    ClearCodexSkillButtonHover(picker)
    ClearCodexSkillPickerRowHover(picker)
    picker.settings := settings
    ApplyCodexSkillPickerTheme(settings)
    LayoutCodexSkillSettingsTabs(settings, picker.sections)
    RefreshCodexSkillView(settings, GetSelectedCodexSkillEntry(picker))
    Gui, CodexSkillSettings:Show, Hide AutoSize, Codex Skills Settings
    position := GetCodexSkillPickerPosition(window, picker.mouseX, picker.mouseY, owner)
    picker.shown := false
    Gui, CodexSkillPicker:+Disabled
    Gui, CodexSkillPicker:Hide
    settings.shown := true
    Gui, CodexSkillSettings:Show, %position%, Codex Skills Settings
    GuiControl, CodexSkillSettings:Focus, %list%
}

CodexSkillSettingsEscape() {
    CloseCodexSkillSettings()
}

CodexSkillSettingsClose() {
    CloseCodexSkillSettings()
}

CloseCodexSkillSettings() {
    global CodexSkillPicker
    picker := CodexSkillPicker
    if (!picker.settings || picker.deleting)
        return
    SetTimer, RefreshCodexSkillFilter, Off
    ClearCodexSkillButtonHover(picker.settings)
    ClearCodexSkillPickerRowHover(picker.settings)
    Gui, CodexSkillSettings:Destroy
    picker.settings := ""
    Gui, CodexSkillPicker:-Disabled
    ShowCodexSkillPickerWindow(picker, true)
}

ShowAllCodexSkills() {
    ActivateCodexSkillPickerTab(CurrentCodexSkillView(), 0)
}

SelectCodexSkillPickerTab(control) {
    view := CurrentCodexSkillView()
    if (view.tabIndices.HasKey(control))
        ActivateCodexSkillPickerTab(view, view.tabIndices[control])
}

ActivateCodexSkillPickerTab(view, index) {
    if (view.activeSection != index) {
        previous := view.activeSection ? view.tabButtons[view.activeSection] : view.allTab
        view.activeSection := index
        current := index ? view.tabButtons[index] : view.allTab
        if (view.gui = "CodexSkillSettings") {
            GuiControl, CodexSkillSettings:, % view.search, % ""
            SetTimer, RefreshCodexSkillFilter, Off
            UpdateCodexSkillSettingsSearch(view)
        }
        RefreshCodexSkillView(view)
        for _, tab in [previous, current]
            DllCall("InvalidateRect", "Ptr", tab, "Ptr", 0, "Int", 0)
    }
    GuiControl, % view.gui ":Focus", % view.list
}

GetInstalledCodexSkillNames() {
    roots := GetCodexSkillUserRoots()
    roots.Push(roots[1] "\.system")
    skillNames := ""
    for _, root in roots {
        Loop, Files, % root "\*", D
        {
            if (RegExMatch(A_LoopFileName, "^[a-zA-Z0-9][a-zA-Z0-9_-]*$")
                && FileExist(A_LoopFileFullPath "\SKILL.md"))
                skillNames .= (skillNames = "" ? "" : "`n") A_LoopFileName
        }
    }
    Sort, skillNames, U
    return skillNames = "" ? [] : StrSplit(skillNames, "`n")
}

RefreshCodexSkillPicker(selectedSettingsEntry := "") {
    global CodexSkillPicker
    RefreshCodexSkillView(CodexSkillPicker)
    if (CodexSkillPicker.settings)
        RefreshCodexSkillView(CodexSkillPicker.settings, selectedSettingsEntry)
}

CurrentCodexSkillView() {
    global CodexSkillPicker
    return A_Gui = "CodexSkillSettings" ? CodexSkillPicker.settings : CodexSkillPicker
}

FilterCodexSkillView() {
    global CodexSkillPicker
    CodexSkillPicker.filterView := CurrentCodexSkillView()
    SetTimer, RefreshCodexSkillFilter, -25
}

RefreshCodexSkillFilter() {
    global CodexSkillPicker
    view := CodexSkillPicker.filterView
    if (view.window)
        RefreshCodexSkillView(view)
}

ReadCodexSkillSearch(view) {
    GuiControlGet, search, % view.gui ":", % view.search
    return LTrim(Trim(search), "$")
}

RefreshCodexSkillView(view, selectedEntry := "") {
    global CodexSkillPicker
    picker := CodexSkillPicker
    if (selectedEntry = "")
        selectedEntry := GetSelectedCodexSkillEntry(view)
    managing := view.gui = "CodexSkillSettings"
    ClearCodexSkillPickerRowHover(view)
    search := ReadCodexSkillSearch(view)
    view.searchText := search
    rows := ""
    selectedRow := 0
    view.visible := GetVisibleCodexSkillTabEntries(picker.sections, picker.skills, view.activeSection, search, picker.aliases)

    for row, entry in view.visible {
        label := GetCodexSkillRowLabel(entry, picker.aliases)
        rows .= "|" StrReplace(label, "|", Chr(0x2502))
        if (entry = selectedEntry && (managing || !GetCodexSkillDividerId(entry)))
            selectedRow := row
    }
    if (!selectedRow && view.visible.Length() && (managing || search != ""))
        selectedRow := 1
    view.selectedRow := selectedRow
    emptyTabText := managing ? "Choose All skills to add skills to this tab."
        : "Right-click a skill in All skills to move it here."
    view.emptyText := rows != "" ? "" : (search != "" ? "No matches"
        : (view.activeSection ? emptyTabText : "No skills here yet"))
    GuiControl, % view.gui ":", % view.list, % rows != "" ? rows : "|" view.emptyText
    if (selectedRow)
        GuiControl, % view.gui ":Choose", % view.list, %selectedRow%
    if (managing)
        UpdateCodexSkillSettingsActions()
    ResizeCodexSkillView(view)
}

GetCodexSkillRowLabel(entry, aliases := "") {
    if (GetCodexSkillDividerId(entry)) {
        title := DecodeCodexSkillTitle(entry)
        return title = "" ? "Divider" : "-----" title "------"
    }
    alias := GetCodexSkillAlias(aliases, entry)
    return alias != "" ? alias : "$" entry
}

SelectCodexSkillPickerRow() {
    global CodexSkillPicker
    picker := CodexSkillPicker
    if (!picker.window)
        return
    row := GetSelectedCodexSkillRow(picker)
    if (GetCodexSkillDividerId(picker.visible[row])) {
        if (GetKeyState("LButton", "P"))
            row := picker.selectedRow
        else {
            direction := picker.selectedRow && row < picker.selectedRow ? -1 : 1
            next := FindCodexSkillPickerRow(picker.visible, row, direction)
            row := next ? next : FindCodexSkillPickerRow(picker.visible, row, -direction)
        }
        GuiControl, CodexSkillPicker:Choose, % picker.list, %row%
    }
    picker.selectedRow := row
}

FindCodexSkillPickerRow(entries, row, direction) {
    while (GetCodexSkillDividerId(entries[row]))
        row += direction
    return entries[row] = "" ? 0 : row
}

FindCodexSkillIndex(skills, skill) {
    for index, name in skills {
        if (name = skill)
            return index
    }
    return 0
}

GetSelectedCodexSkillRow(view) {
    GuiControlGet, row, % view.gui ":", % view.list
    return row + 0
}

GetSelectedCodexSkillEntry(view) {
    return view.visible[GetSelectedCodexSkillRow(view)]
}

UpdateCodexSkillSettingsActions() {
    global CodexSkillPicker
    picker := CodexSkillPicker
    settings := picker.settings
    if (!settings)
        return
    skill := GetSelectedCodexSkillEntry(settings)
    divider := GetCodexSkillDividerId(skill)
    state := skill = "" ? "Disable" : "Enable"
    assignmentState := skill != "" && !divider ? "Enable" : "Disable"
    GuiControl, CodexSkillSettings:%assignmentState%, % settings.sectionActionButton
    UpdateCodexSkillAutoEnterButton(picker, divider ? "" : skill)
    deleteState := divider || GetCodexSkillDeletionPaths(skill).Length() ? "Enable" : "Disable"
    GuiControl, CodexSkillSettings:%deleteState%, % settings.deleteButton
    GuiControl, CodexSkillSettings:, % settings.deleteButton, % divider ? "Remove divider" : "Delete skill"
    assigned := !divider && FindCodexSkillEntrySection(picker.sections, skill)
    actionLabel := (assigned ? "Move to tab" : "Add to tab") "  " Chr(0x25BE)
    GuiControl, CodexSkillSettings:, % settings.sectionActionButton, %actionLabel%
    GuiControl, CodexSkillSettings:%state%, % settings.renameButton
    GuiControl, CodexSkillSettings:, % settings.renameButton, % divider ? "Rename divider" : "Edit alias"
    canReorder := settings.activeSection && settings.searchText = ""
    dividerState := canReorder ? "Enable" : "Disable"
    GuiControl, CodexSkillSettings:%dividerState%, % settings.addDividerButton
    upState := canReorder && GetCodexSkillReorderTarget(settings.visible, skill, -1) != "" ? "Enable" : "Disable"
    downState := canReorder && GetCodexSkillReorderTarget(settings.visible, skill, 1) != "" ? "Enable" : "Disable"
    GuiControl, CodexSkillSettings:%upState%, % settings.moveUpButton
    GuiControl, CodexSkillSettings:%downState%, % settings.moveDownButton
}

ManageCodexSkillSection() {
    global CodexSkillPicker
    picker := CodexSkillPicker
    settings := picker.settings
    skill := GetSelectedCodexSkillEntry(settings)
    if (skill = "" || GetCodexSkillDividerId(skill))
        return
    WinGetPos, x, y,, height, % "ahk_id " settings.sectionActionButton
    ShowCodexSkillSectionMenu(settings.window, skill, x, y + height)
}

ShowCodexSkillSectionMenu(window, skill, x, y) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    view := picker.settings ? picker.settings : picker
    if (view.window != window || !WinActive("ahk_id " window)
        || !FindCodexSkillIndex(picker.skills, skill))
        return
    ClearCodexSkillButtonHover(view)
    ClearCodexSkillPickerRowHover(view)
    current := FindCodexSkillEntrySection(picker.sections, skill)
    Menu, CodexSkillSectionChoices, UseErrorLevel
    if (!picker.settings) {
        edit := Func("EditCodexSkillAlias").Bind(skill)
        label := GetCodexSkillAlias(picker.aliases, skill) != "" ? "Edit alias..." : "Set alias..."
        Menu, CodexSkillSectionChoices, Add, %label%, % edit
        toggleAutoEnter := Func("ToggleCodexSkillAutoEnter").Bind(skill)
        Menu, CodexSkillSectionChoices, Add, &Auto-enter, % toggleAutoEnter
        if (IsCodexSkillAutoEnterEnabled(picker, skill))
            Menu, CodexSkillSectionChoices, Check, &Auto-enter
        Menu, CodexSkillSectionChoices, Add
    }
    for index, section in picker.sections {
        label := (current ? "Move to " : "Add to ") StrReplace(section.title, "&", "&&")
        choose := Func("SetCodexSkillSection").Bind(skill, index)
        Menu, CodexSkillSectionChoices, Add, %label%, % choose
        if (index = current)
            Menu, CodexSkillSectionChoices, Check, %label%
    }
    if (current) {
        remove := Func("SetCodexSkillSection").Bind(skill, 0)
        Menu, CodexSkillSectionChoices, Add, Remove from tab, % remove
    }
    create := Func("CreateCodexSkillSection").Bind(skill)
    Menu, CodexSkillSectionChoices, Add, + New tab, % create
    CoordMode, Menu, Screen
    picker.interacting := true
    try {
        Menu, CodexSkillSectionChoices, Show, %x%, %y%
    } finally {
        Menu, CodexSkillSectionChoices, Delete
        picker.interacting := false
    }
}

SetCodexSkillSection(skill, destination) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    if (!picker.window)
        return
    sections := CopyCodexSkillSections(picker.sections)
    if (AssignCodexSkillToSection(sections, skill, destination))
        SaveCodexSkillSections(sections, skill)
}

AddCodexSkillSection() {
    CreateCodexSkillSection()
}

CreateCodexSkillSection(skill := "") {
    global CodexSkillPicker
    picker := CodexSkillPicker
    settings := picker.settings
    if (!picker.window)
        return
    view := settings ? settings : picker
    if (!PromptForCodexSkillSectionTitle(view, "Add tab", picker.sections, 0, title))
        return
    sections := CopyCodexSkillSections(picker.sections)
    index := sections.Push({title: title, entries: []})
    if (skill != "")
        AssignCodexSkillToSection(sections, skill, index)
    if (SaveCodexSkillSections(sections, skill, index, settings ? index : -1)) {
        GuiControl, % view.gui ":", % view.search, % ""
        SetTimer, RefreshCodexSkillFilter, Off
        RefreshCodexSkillView(view, skill)
        GuiControl, % view.gui ":Focus", % view.list
    }
}

CreateCodexSkillDivider() {
    global CodexSkillPicker
    picker := CodexSkillPicker
    settings := picker.settings
    index := settings.activeSection
    if (!index || ReadCodexSkillSearch(settings) != "" || settings.searchText != "")
        return

    entry := GetSelectedCodexSkillEntry(settings)
    afterIndex := FindCodexSkillIndex(picker.sections[index].entries, entry)
    if (!PromptForCodexSkillDividerTitle("Add divider", "", title))
        return
    sections := CopyCodexSkillSections(picker.sections)
    divider := AddCodexSkillDivider(sections, index, afterIndex, title)
    SaveCodexSkillSections(sections, divider)
}

PromptForCodexSkillDividerTitle(caption, currentTitle, ByRef title) {
    Gui, CodexSkillSettings:+OwnDialogs
    InputBox, title, %caption%, Divider title (optional),, 320, 138,,,,, %currentTitle%
    if (ErrorLevel)
        return false
    title := Trim(title)
    return true
}

RenameSelectedCodexSkillEntry() {
    global CodexSkillPicker
    picker := CodexSkillPicker
    entry := GetSelectedCodexSkillEntry(picker.settings)
    if (dividerId := GetCodexSkillDividerId(entry)) {
        if (!PromptForCodexSkillDividerTitle("Rename divider", DecodeCodexSkillTitle(entry), title))
            return
        sections := CopyCodexSkillSections(picker.sections)
        index := FindCodexSkillEntrySection(sections, entry, entryIndex)
        replacement := EncodeCodexSkillTitle("tab-divider:" dividerId, title)
        sections[index].entries[entryIndex] := replacement
        SaveCodexSkillSections(sections, replacement)
        return
    }
    EditCodexSkillAlias(entry)
}

RemoveCodexSkillSection(index) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    if (!picker.settings || !picker.sections[index])
        return
    sections := CopyCodexSkillSections(picker.sections)
    removed := sections.RemoveAt(index)
    if (removed.entries.Length()) {
        message := "Remove the " removed.title " tab? Its skills will still be available in All skills."
        Gui, CodexSkillSettings:+OwnDialogs
        MsgBox, 0x124, Remove tab, %message%
        IfMsgBox, No
            return
    }
    if (SaveCodexSkillSections(sections, "", -1, Min(index, sections.Length()))) {
        GuiControl, CodexSkillSettings:, % picker.settings.search, % ""
        SetTimer, RefreshCodexSkillFilter, Off
        RefreshCodexSkillView(picker.settings)
    }
}

PromptForCodexSkillSectionTitle(view, caption, sections, index, ByRef title) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    currentTitle := index ? sections[index].title : ""
    Gui, % view.gui ":+OwnDialogs"
    picker.interacting := true
    prompt := "Tab name"
    try {
        Loop {
            InputBox, title, %caption%, %prompt%,, 320, 138,,,,, %currentTitle%
            if (ErrorLevel)
                return false
            title := Trim(title)
            if (title != "" && !HasCodexSkillSectionTitle(sections, title, index))
                return true
            prompt := title = "" ? "Enter a tab name." : "That tab already exists. Enter another name."
            currentTitle := title
        }
    } finally {
        picker.interacting := false
    }
}

GetCodexSkillUserRoots() {
    EnvGet, userProfile, USERPROFILE
    EnvGet, codexHome, CODEX_HOME
    if (codexHome = "")
        codexHome := userProfile "\.codex"
    return [RTrim(codexHome, "\/") "\skills", RTrim(userProfile, "\/") "\.agents\skills"]
}

GetCodexSkillDeletionPaths(skill) {
    paths := []
    if (!RegExMatch(skill, "^[a-zA-Z0-9][a-zA-Z0-9_-]*$"))
        return paths

    for _, root in GetCodexSkillUserRoots() {
        ; GetFullPathName normalizes the root before appending the single validated folder name.
        if (!RegExMatch(root, "i)^[a-z]:[\\/]"))
            continue
        VarSetCapacity(resolved, 32768 * 2)
        length := DllCall("GetFullPathNameW", "WStr", root, "UInt", 32768, "Ptr", &resolved, "Ptr", 0, "UInt")
        if (!length || length >= 32768)
            continue
        folder := RTrim(StrGet(&resolved, length, "UTF-16"), "\") "\" skill
        if (FileExist(folder "\SKILL.md") && IsUnlinkedCodexSkillFolder(folder) && !FindCodexSkillIndex(paths, folder))
            paths.Push(folder)
    }
    return paths
}

IsUnlinkedCodexSkillFolder(folder) {
    ; Walk up to the drive root so a junction cannot redirect a deletion outside the skill root.
    while (StrLen(folder) > 3) {
        attributes := DllCall("GetFileAttributesW", "WStr", folder, "UInt")
        if (attributes = 0xFFFFFFFF || !(attributes & 0x10) || (attributes & 0x400))
            return false
        SplitPath, folder,, parent
        if (parent = folder || parent = "")
            return false
        folder := parent
    }
    return true
}

RemoveSelectedCodexSkillEntry() {
    global CodexSkillPicker
    picker := CodexSkillPicker
    entry := GetSelectedCodexSkillEntry(picker.settings)
    if (!GetCodexSkillDividerId(entry)) {
        DeleteSelectedCodexSkill()
        return
    }
    index := FindCodexSkillEntrySection(picker.sections, entry, row)
    if (!index)
        return
    sections := CopyCodexSkillSections(picker.sections)
    sections[index].entries.RemoveAt(row)
    SaveCodexSkillSections(sections)
}

DeleteSelectedCodexSkill() {
    global CodexSkillPicker
    picker := CodexSkillPicker
    settings := picker.settings
    skill := GetSelectedCodexSkillEntry(settings)
    paths := GetCodexSkillDeletionPaths(skill)
    if (picker.deleting || !paths.Length())
        return

    picker.deleting := true
    try {
        message := "Move $" skill " to the Recycle Bin?`n`n"
        for _, folder in paths
            message .= folder "`n"
        Gui, CodexSkillSettings:+OwnDialogs
        MsgBox, 0x134, Delete skill, %message%
        IfMsgBox, Yes
            confirmed := true
        if (!confirmed)
            return

        currentPaths := GetCodexSkillDeletionPaths(skill)
        for _, folder in paths {
            if (!FindCodexSkillIndex(currentPaths, folder)) {
                MsgBox, 48, Delete skill, The skill folders changed. Reopen the picker and try again.
                return
            }
        }
        try
            recycled := RecycleCodexSkillFolders(settings.window, paths)
        catch
            recycled := false

        picker.skills := GetInstalledCodexSkillNames()
        if (!FindCodexSkillIndex(picker.skills, skill) && FindCodexSkillEntrySection(picker.sections, skill)) {
            sections := CopyCodexSkillSections(picker.sections)
            AssignCodexSkillToSection(sections, skill, 0)
            if (!SaveCodexSkillSections(sections))
                RefreshCodexSkillPicker()
        }
        else
            RefreshCodexSkillPicker()
        WinActivate, % "ahk_id " settings.window
        GuiControl, CodexSkillSettings:Focus, % settings.list
        if (!recycled)
            MsgBox, 48, Delete skill, Windows did not recycle every selected folder. Any remaining copies are still listed.
    }
    finally {
        picker.deleting := false
    }
}

RecycleCodexSkillFolders(window, paths) {
    ; IFileOperation uses recycle-only deletion with the shell's undo and warning UI.
    operation := ComObjCreate("{3AD05575-8857-4850-9277-11B85BDB8E09}", "{947AAB5F-0A5C-4C13-B4D6-4BF7836FC9F8}")
    if (!operation)
        return false

    try {
        vtable := NumGet(operation + 0, "Ptr")
        ; FOFX_ADDUNDORECORD | FOFX_RECYCLEONDELETE | FOF_WANTNUKEWARNING.
        if (DllCall(NumGet(vtable + 5 * A_PtrSize, "Ptr"), "Ptr", operation, "UInt", 0x20084000, "Int") < 0)
            return false
        DllCall(NumGet(vtable + 9 * A_PtrSize, "Ptr"), "Ptr", operation, "Ptr", window, "Int")
        VarSetCapacity(shellItemIID, 16)
        DllCall("ole32\CLSIDFromString", "WStr", "{43826D1E-E718-42EE-BC55-A1E261C37BFE}", "Ptr", &shellItemIID)
        for _, folder in paths {
            result := DllCall("shell32\SHCreateItemFromParsingName", "WStr", folder, "Ptr", 0, "Ptr", &shellItemIID, "PtrP", item, "Int")
            if (result < 0 || !item)
                return false
            result := DllCall(NumGet(vtable + 18 * A_PtrSize, "Ptr"), "Ptr", operation, "Ptr", item, "Ptr", 0, "Int")
            ObjRelease(item)
            if (result < 0)
                return false
        }
        ; PerformOperations may succeed even when the user cancels.
        if (DllCall(NumGet(vtable + 21 * A_PtrSize, "Ptr"), "Ptr", operation, "Int") < 0
            || DllCall(NumGet(vtable + 22 * A_PtrSize, "Ptr"), "Ptr", operation, "IntP", aborted, "Int") < 0
            || aborted)
            return false
        for _, folder in paths {
            if (FileExist(folder))
                return false
        }
        return true
    }
    finally {
        ObjRelease(operation)
    }
}

MoveCodexSkillUp() {
    MoveCodexSkillEntry(-1)
}

MoveCodexSkillDown() {
    MoveCodexSkillEntry(1)
}

MoveCodexSkillEntry(direction) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    settings := picker.settings
    if (!settings.activeSection || ReadCodexSkillSearch(settings) != "" || settings.searchText != "")
        return

    entry := GetSelectedCodexSkillEntry(settings)
    neighbor := GetCodexSkillReorderTarget(settings.visible, entry, direction)
    if (neighbor = "")
        return
    sections := CopyCodexSkillSections(picker.sections)
    ReorderCodexSkillEntry(sections, entry, neighbor)
    SaveCodexSkillSections(sections, entry)
}

SaveCodexSkillSections(sections, selectedSettingsEntry := "", activeSection := -1, settingsSection := -1) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    entries := SerializeCodexSkillSections(sections)
    IniWrite, %entries%, % picker.settingsPath, Sections, Skills
    if (ErrorLevel) {
        view := picker.settings ? picker.settings : picker
        Gui, % view.gui ":+OwnDialogs"
        picker.interacting := true
        try {
            MsgBox, 16, Codex Skills, Could not save tabs.
        } finally {
            picker.interacting := false
        }
        return false
    }

    if (activeSection = -1)
        activeSection := picker.activeSection
            ? FindCodexSkillSectionByTitle(sections, picker.sections[picker.activeSection].title) : 0
    tabsChanged := sections.Length() != picker.sections.Length()
    if (!tabsChanged) {
        for index, section in sections {
            if (section.title !== picker.sections[index].title) {
                tabsChanged := true
                break
            }
        }
    }
    settings := picker.settings
    if (settings) {
        if (settingsSection = -1)
            settingsSection := settings.activeSection
                ? FindCodexSkillSectionByTitle(sections, picker.sections[settings.activeSection].title) : 0
        settings.activeSection := settingsSection
    }
    picker.sections := sections
    picker.activeSection := activeSection
    if (tabsChanged) {
        LayoutCodexSkillPickerTabs(picker)
        if (settings)
            LayoutCodexSkillSettingsTabs(settings, sections)
    }
    RefreshCodexSkillPicker(selectedSettingsEntry)
    if (picker.settings)
        GuiControl, CodexSkillSettings:Focus, % picker.settings.list
    return true
}

LoadCodexSkillAutoEnter(path) {
    skills := {}
    IniRead, entries, %path%, AutoEnter
    Loop, Parse, entries, `n, `r
        if (RegExMatch(A_LoopField, "^([a-zA-Z0-9][a-zA-Z0-9_-]*)=([01])\z", preference))
            skills[GetCodexSkillKey(preference1)] := preference2 = "1"
    return skills
}

IsCodexSkillAutoEnterEnabled(picker, skill) {
    return picker.autoEnter[GetCodexSkillKey(skill)] = 1
}

GetCodexSkillAutoEnterIcon() {
    return Chr(0x21B5)
}

UpdateCodexSkillAutoEnterButton(picker, skill) {
    settings := picker.settings
    button := settings.pressEnterButton
    settings.pressEnter := IsCodexSkillAutoEnterEnabled(picker, skill)
    state := skill = "" ? "Disable" : "Enable"
    label := skill = "" ? "Select a skill to set Auto-enter"
        : "Auto-enter for $" skill " (" (settings.pressEnter ? "on" : "off") ")"
    GuiControl, CodexSkillSettings:%state%, %button%
    GuiControl, CodexSkillSettings:, %button%, %label%
    DllCall("InvalidateRect", "Ptr", button, "Ptr", 0, "Int", 0)
    if (settings.hoveredButton = button) {
        ToolTip,,,, 20
        TrackCodexSkillMouse(button, 0x3)
    }
}

ToggleSelectedCodexSkillAutoEnter() {
    global CodexSkillPicker
    if (CodexSkillPicker.settings)
        ToggleCodexSkillAutoEnter(GetSelectedCodexSkillEntry(CodexSkillPicker.settings))
}

ToggleCodexSkillAutoEnter(skill) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    settings := picker.settings
    if (!picker.window || !FindCodexSkillIndex(picker.skills, skill))
        return
    value := IsCodexSkillAutoEnterEnabled(picker, skill) ? 0 : 1
    IniWrite, %value%, % picker.settingsPath, AutoEnter, %skill%
    if (ErrorLevel) {
        view := settings ? settings : picker
        Gui, % view.gui ":+OwnDialogs"
        MsgBox, 48, Codex Skills, Could not save Auto-enter for this skill.
        return
    }
    picker.autoEnter[GetCodexSkillKey(skill)] := value
    DllCall("InvalidateRect", "Ptr", picker.list, "Ptr", 0, "Int", 0)
    if (settings) {
        DllCall("InvalidateRect", "Ptr", settings.list, "Ptr", 0, "Int", 0)
        UpdateCodexSkillAutoEnterButton(picker, skill)
    }
}

InsertCodexSkill(skill := "", window := 0) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    if (!picker.window || picker.settings || picker.interacting || (window && window != picker.window)
        || !WinActive("ahk_id " picker.window))
        return
    if (ReadCodexSkillSearch(picker) != picker.searchText) {
        RefreshCodexSkillView(picker)
        if (window)
            return
    }
    if (skill = "")
        skill := GetSelectedCodexSkillEntry(picker)
    if (skill = "" || GetCodexSkillDividerId(skill))
        return

    pressEnter := IsCodexSkillAutoEnterEnabled(picker, skill)
    if (pressEnter) {
        ; The Enter key used to choose the skill belongs to the picker.
        KeyWait, Enter
        KeyWait, NumpadEnter
        if (CodexSkillPicker.window != picker.window)
            return
    }
    if (!CloseCodexSkillPicker())
        return

    SendInput, % "{Text}$" skill
    if (pressEnter && WinActive("ahk_id " picker.target))
        SendInput, {Enter}
}

CodexSkillPickerEscape() {
    CloseCodexSkillPicker()
}

CodexSkillPickerClose() {
    CloseCodexSkillPicker()
}

CloseCodexSkillPicker() {
    global CodexSkillPicker
    picker := CodexSkillPicker
    target := picker.target
    DestroyCodexSkillPicker()
    if (!WinExist("ahk_id " target))
        return false

    WinActivate, ahk_id %target%
    WinWaitActive, ahk_id %target%,, 0.5
    if (ErrorLevel)
        return false
    if (picker.targetControl && DllCall("IsChild", "Ptr", target, "Ptr", picker.targetControl))
        ControlFocus,, % "ahk_id " picker.targetControl
    return WinActive("ahk_id " target)
}

DestroyCodexSkillPicker() {
    global CodexSkillPicker
    if (!CodexSkillPicker.window)
        return
    SetTimer, RefreshCodexSkillFilter, Off
    RemoveCodexSkillTabDrag(CodexSkillPicker)
    view := CodexSkillPicker.settings ? CodexSkillPicker.settings : CodexSkillPicker
    ClearCodexSkillButtonHover(view)
    ClearCodexSkillPickerRowHover(view)
    OnMessage(0x002B, Func("DrawCodexSkillPickerItem"), 0)
    OnMessage(0x0084, Func("OnCodexSkillSettingsHitTest"), 0)
    OnMessage(0x0115, Func("OnCodexSkillPickerMouse"), 0)
    OnMessage(0x0200, Func("OnCodexSkillPickerMouse"), 0)
    OnMessage(0x0202, Func("OnCodexSkillPickerClick"), 0)
    OnMessage(0x0205, Func("OnCodexSkillPickerClick"), 0)
    OnMessage(0x020A, Func("OnCodexSkillPickerMouse"), 0)
    OnMessage(0x02A1, Func("OnCodexSkillPickerMouse"), 0)
    OnMessage(0x02A3, Func("OnCodexSkillPickerMouse"), 0)
    OnMessage(0x0006, Func("OnCodexSkillPickerActivation"), 0)
    if (CodexSkillPicker.settings)
        Gui, CodexSkillSettings:Destroy
    Gui, CodexSkillPicker:Destroy
    CodexSkillPicker.colorText := ""
    CodexSkillPicker := {}
}

ShowTypeClipboardHotkeys() {
    help =
    (LTrim
    TypeClipboard F-key helpers

    F1 or Shift+right-click = pick a Codex skill
    Shift+F1 = Chrome console.log/print helper; fallback Ctrl+Shift+'
    F2 = Windows screenshot snip
    F3 = wrap copied selection in backticks; Splunk sends Ctrl+Shift+C
    F4 = Ctrl+Shift+Enter audio+screenshot
    F6 = switch SkedPal with the last app or Chrome tab
    Ctrl+Shift+F7 = approve or arm one Chrome debugging request
    )
    MsgBox, 64, TypeClipboard Hotkeys, %help%
}

MoveActiveWindowToConfiguredSide(side) {
    global WindowSnapPercent
    MoveActiveWindowToSide(side, WindowSnapPercent)
}

ToggleSkedPal() {
    global LastNonSkedPalHwnd, LastSkedPalToggleSource
    activeHwnd := WinExist("A")
    WinGetTitle, activeTitle, ahk_id %activeHwnd%
    WinGet, activeProcess, ProcessName, ahk_id %activeHwnd%

    if (activeProcess = "chrome.exe" && InStr(activeTitle, "SkedPal", false))
    {
        if (LastSkedPalToggleSource = "external" && IsValidLastNonSkedPalWindow())
            WinActivate, ahk_id %LastNonSkedPalHwnd%
        else
            FocusOtherSkedPalForMonitorLayout()
        return
    }

    if (activeProcess = "chrome.exe")
        LastSkedPalToggleSource := "chrome-tab"
    else if (!IsDesktopOrShellWindow(activeHwnd))
    {
        LastNonSkedPalHwnd := activeHwnd
        LastSkedPalToggleSource := "external"
    }
    FocusSkedPalForMonitorLayout()
}

FocusSkedPalForMonitorLayout() {
    SysGet, monitorCount, MonitorCount
    if (monitorCount = 1)
        SendInput, ^+9
    else
        SendInput, ^+7
}

FocusOtherSkedPalForMonitorLayout() {
    SysGet, monitorCount, MonitorCount
    if (monitorCount = 1)
        SendInput, ^+8
    else
        SendInput, ^+6
}

IsValidLastNonSkedPalWindow() {
    global LastNonSkedPalHwnd

    if (!LastNonSkedPalHwnd || !WinExist("ahk_id " LastNonSkedPalHwnd))
        return false

    WinGet, targetProcess, ProcessName, ahk_id %LastNonSkedPalHwnd%
    WinGetTitle, targetTitle, ahk_id %LastNonSkedPalHwnd%
    return !(targetProcess = "chrome.exe" && InStr(targetTitle, "SkedPal", false))
}

IsDesktopOrShellWindow(hwnd) {
    if (!hwnd)
        return true

    WinGetClass, windowClass, ahk_id %hwnd%
    return (windowClass = "Progman"
        || windowClass = "WorkerW"
        || windowClass = "Shell_TrayWnd"
        || windowClass = "Shell_SecondaryTrayWnd"
        || windowClass = "MultitaskingViewFrame")
}

MoveActiveWindowToLeft50Percent() {
    MoveActiveWindowToSide("left", 0.5)
}

MoveActiveWindowToRight50Percent() {
    MoveActiveWindowToSide("right", 0.5)
}

MoveActiveWindowToSide(side, widthPercent) {
    activeHwnd := WinExist("A")
    if (!activeHwnd)
        return

    WinRestore, ahk_id %activeHwnd%
    WinGetPos, windowX, windowY, windowWidth, windowHeight, ahk_id %activeHwnd%
    centerX := windowX + (windowWidth / 2)
    centerY := windowY + (windowHeight / 2)

    SysGet, monitorCount, MonitorCount
    SysGet, workArea, MonitorWorkArea, 1
    Loop, %monitorCount%
    {
        SysGet, candidateWorkArea, MonitorWorkArea, %A_Index%
        if (centerX >= candidateWorkAreaLeft && centerX < candidateWorkAreaRight
            && centerY >= candidateWorkAreaTop && centerY < candidateWorkAreaBottom)
        {
            workAreaLeft := candidateWorkAreaLeft
            workAreaTop := candidateWorkAreaTop
            workAreaRight := candidateWorkAreaRight
            workAreaBottom := candidateWorkAreaBottom
            break
        }
    }

    targetWidth := Round((workAreaRight - workAreaLeft) * widthPercent)
    targetHeight := workAreaBottom - workAreaTop
    targetX := (side = "left") ? workAreaLeft : workAreaRight - targetWidth
    WinMove, ahk_id %activeHwnd%,, %targetX%, %workAreaTop%, %targetWidth%, %targetHeight%
}

ShowFKeyReminder() {
    global FKeyReminderHwnd, FKeyReminderDim, FKeyReminderShort
    Gui, FKeyReminder:Destroy
    Gui, FKeyReminder:+AlwaysOnTop -Caption +ToolWindow +E0x08000020 +HwndFKeyReminderHwnd
    Gui, FKeyReminder:Margin, 8, 4
    Gui, FKeyReminder:Color, 2D2A2D
    Gui, FKeyReminder:Font, s9 cFFFFFF, Segoe UI
    Gui, FKeyReminder:Add, Text,, %FKeyReminderShort%
    Gui, FKeyReminder:Show, NoActivate AutoSize, TypeClipboard F Keys
    PositionFKeyReminder()
    WinSet, Transparent, %FKeyReminderDim%, ahk_id %FKeyReminderHwnd%
    SetTimer, WatchFKeyReminderHover, 120
}

WatchFKeyReminderHover:
    if (!FKeyReminderHwnd)
        return
    if (!WinExist("ahk_id " FKeyReminderHwnd))
    {
        SetTimer, WatchFKeyReminderHover, Off
        FKeyReminderHwnd := ""
        return
    }
    MouseGetPos, mouseX, mouseY
    WinGetPos, reminderX, reminderY, reminderW, reminderH, ahk_id %FKeyReminderHwnd%
    isHovering := (mouseX >= reminderX && mouseX <= reminderX + reminderW && mouseY >= reminderY && mouseY <= reminderY + reminderH)
    if (isHovering)
    {
        WinSet, Transparent, %FKeyReminderBright%, ahk_id %FKeyReminderHwnd%
        if (!FKeyReminderTooltipVisible)
            ShowFKeyReminderTooltip()
    }
    else
    {
        if (FKeyReminderTooltipVisible)
            HideFKeyReminderTooltip()
        WinSet, Transparent, %FKeyReminderDim%, ahk_id %FKeyReminderHwnd%
    }
return

ShowFKeyReminderTooltip() {
    global FKeyReminderLong, FKeyReminderTooltipVisible
    MouseGetPos, mouseX, mouseY
    tooltipX := mouseX - 280
    tooltipY := mouseY - 92
    ToolTip, %FKeyReminderLong%, %tooltipX%, %tooltipY%, 19
    FKeyReminderTooltipVisible := true
}

HideFKeyReminderTooltip() {
    global FKeyReminderTooltipVisible
    ToolTip,,,, 19
    FKeyReminderTooltipVisible := false
}

PositionFKeyReminder() {
    global FKeyReminderHwnd
    SysGet, workArea, MonitorWorkArea
    WinGetPos,,, reminderW, reminderH, ahk_id %FKeyReminderHwnd%
    x := workAreaLeft 
    y := workAreaBottom - reminderH - 2
    WinMove, ahk_id %FKeyReminderHwnd%,, %x%, %y%
}

StartVirtualGamepadRtToXHelper() {
    EnvGet, localAppData, LOCALAPPDATA
    pythonwPath := localAppData . "\\Microsoft\\WindowsApps\\pythonw.exe"
    helperPath := A_ScriptDir . "\\typeclipboard-rt-to-virtual-x.py"
    if (!FileExist(pythonwPath) || !FileExist(helperPath))
        return

    command := """" pythonwPath """ """ helperPath """ --parent-pid " DllCall("GetCurrentProcessId", "UInt")
    Run, %command%,, Hide
}




