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
FKeyReminderLong := "F1 = pick a favorite Codex skill`nShift+F1 = Chrome log/print helper; fallback Ctrl+Shift+'`nF2 = Windows screenshot snip`nF3 = wrap selection in backticks; Splunk sends Ctrl+Shift+C`nF4 = Ctrl+Shift+Enter audio+screenshot`nF6 = switch SkedPal with the last app or Chrome tab`nCtrl+Shift+F7 = approve or arm one Chrome debugging request"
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

; F1 opens the picker. Shift+F1 keeps the log helper.
$F1::
    ShowCodexSkillPicker()
    KeyWait, F1
return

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

; Alt/Ctrl remaps.
*!t::SendShortcut("^t")  ; Alt+T ? Ctrl+T (Open new tab)
*!w::SendShortcut("^w")  ; Alt+W ? Ctrl+W (Close tab)
*!c::SendShortcut("^c")  ; Alt+C ? Ctrl+C (Copy)
*!v::SendShortcut("^v")  ; Alt+V ? Ctrl+V (Paste)
*!x::SendShortcut("^x")  ; Alt+X ? Ctrl+X (Cut)
*!f::SendShortcut("^f")  ; Alt+F ? Ctrl+F (Find)
*!z::SendShortcut("^z")  ; Alt+Z ? Ctrl+Z (Undo)
*!a::SendShortcut("^a")  ; Alt+A ? Ctrl+A (Select All)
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



ShowCodexSkillPicker() {
    global CodexSkillPicker

    if (CodexSkillPicker.deleting)
        return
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
    IniRead, savedFavorites, %settingsPath%, Favorites, Skills, commit-push-branch
    IniRead, savedPressEnter, %settingsPath%, Picker, PressEnterAfterInsert, 0
    checked := savedPressEnter = 1 ? 1 : 0

    DestroyCodexSkillPicker()
    Gui, CodexSkillPicker:+AlwaysOnTop +ToolWindow +LabelCodexSkillPicker +Hwndwindow
    Gui, CodexSkillPicker:Margin, 18, 15
    Gui, CodexSkillPicker:Color, 242321, 2E2C29
    Gui, CodexSkillPicker:Font, s9 cC6C0B7, Segoe UI
    Gui, CodexSkillPicker:Add, Text, xm ym, Search skills
    Gui, CodexSkillPicker:Font, s10 cECE9E4, Segoe UI
    Gui, CodexSkillPicker:Add, Edit, xm y+6 w432 h31 -E0x200 +Border hwndsearch gRefreshCodexSkillPicker
    Gui, CodexSkillPicker:Add, Button, xm y+12 w86 h28 hwndfavoritesTab gShowFavoriteCodexSkills, Favorites
    Gui, CodexSkillPicker:Add, Button, x+5 yp w86 h28 hwndallTab gShowAllCodexSkills, All skills
    Gui, CodexSkillPicker:Add, Button, x354 yp w96 h28 hwnddeleteButton gDeleteSelectedCodexSkill, Delete skill
    ; Owner-drawn, fixed-height list rows retain native string search and keyboard selection.
    Gui, CodexSkillPicker:Add, ListBox, xm y+7 w432 h175 -E0x200 -Border +0x150 AltSubmit hwndlist gChooseCodexSkillPickerItem
    Gui, CodexSkillPicker:Add, CheckBox, xm y+10 Checked%checked% hwndpressEnterCheckbox gSaveCodexSkillInsertPreference, Press Enter after insert
    Gui, CodexSkillPicker:Add, Button, xm y+10 w74 h30 hwndmoveUpButton gMoveCodexSkillUp, Move up
    Gui, CodexSkillPicker:Add, Button, x+5 yp w86 h30 hwndmoveDownButton gMoveCodexSkillDown, Move down
    Gui, CodexSkillPicker:Add, Button, x219 yp w133 h30 hwndfavoriteButton gToggleCodexSkillFavorite, Add favorite
    Gui, CodexSkillPicker:Add, Button, x358 yp w92 h30 Default hwndinsertButton gInsertCodexSkill, Insert

    favorites := []
    for _, skill in StrSplit(savedFavorites, ",") {
        skill := Trim(skill)
        if (skill != "" && !FindCodexSkillIndex(favorites, skill))
            favorites.Push(skill)
    }

    CodexSkillPicker := {window: window, target: target, targetControl: targetControlHwnd
        , search: search, list: list, insertButton: insertButton, inFavoritesView: true
        , favoritesTab: favoritesTab, allTab: allTab, favoriteButton: favoriteButton
        , moveUpButton: moveUpButton, moveDownButton: moveDownButton, deleteButton: deleteButton
        , buttons: [favoritesTab, allTab, deleteButton, moveUpButton, moveDownButton, favoriteButton, insertButton]
        , settingsPath: settingsPath, favorites: favorites, pressEnterCheckbox: pressEnterCheckbox
        , skills: GetInstalledCodexSkillNames(), visible: []}
    ApplyCodexSkillPickerTheme(CodexSkillPicker)
    RefreshCodexSkillPicker()
    Gui, CodexSkillPicker:Show, Hide AutoSize, Codex Skills
    position := GetCodexSkillPickerPosition(window, mouseX, mouseY)
    Gui, CodexSkillPicker:Show, %position%, Codex Skills
    GuiControl, CodexSkillPicker:Focus, %list%
}

GetCodexSkillPickerPosition(window, mouseX, mouseY) {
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
    gap := Round(12 * A_ScreenDPI / 96)

    x := mouseX + gap
    y := mouseY + gap
    if (x + width > right)
        x := mouseX - gap - width
    if (y + height > bottom)
        y := mouseY - gap - height

    x := Max(left, Min(x, right - width))
    y := Max(top, Min(y, bottom - height))
    return "x" x " y" y
}

ApplyCodexSkillPickerTheme(picker) {
    ; Dark native window chrome, with a border and caption that match the content.
    DllCall("dwmapi\DwmSetWindowAttribute", "Ptr", picker.window, "UInt", 20, "IntP", 1, "UInt", 4)
    DllCall("dwmapi\DwmSetWindowAttribute", "Ptr", picker.window, "UInt", 34, "UIntP", 0x494541, "UInt", 4)
    DllCall("dwmapi\DwmSetWindowAttribute", "Ptr", picker.window, "UInt", 35, "UIntP", 0x212324, "UInt", 4)
    DllCall("dwmapi\DwmSetWindowAttribute", "Ptr", picker.window, "UInt", 36, "UIntP", 0xE4E9EC, "UInt", 4)
    DllCall("uxtheme\SetWindowTheme", "Ptr", picker.search, "WStr", "DarkMode_CFD", "Ptr", 0)
    DllCall("uxtheme\SetWindowTheme", "Ptr", picker.list, "WStr", "DarkMode_Explorer", "Ptr", 0)
    DllCall("uxtheme\SetWindowTheme", "Ptr", picker.pressEnterCheckbox, "WStr", "DarkMode_Explorer", "Ptr", 0)
    for _, button in picker.buttons
        DllCall("uxtheme\SetWindowTheme", "Ptr", button, "WStr", "DarkMode_Explorer", "Ptr", 0)
    editPadding := Round(9 * A_ScreenDPI / 96)
    SendMessage, 0xD3, 3, % editPadding | (editPadding << 16),, % "ahk_id " picker.search  ; EM_SETMARGINS
    SendMessage, 0x1A0, 0, % Round(29 * A_ScreenDPI / 96),, % "ahk_id " picker.list  ; LB_SETITEMHEIGHT
    OnMessage(0x002B, Func("DrawCodexSkillPickerRow"))
    OnMessage(0x004E, Func("DrawCodexSkillPickerButton"))
}

DrawCodexSkillPickerRow(wParam, drawItem, message, hwnd) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    if (hwnd != picker.window || NumGet(drawItem + 0, 0, "UInt") != 2)  ; ODT_LISTBOX
        return

    ; DRAWITEMSTRUCT has five DWORDs, then two pointer-sized fields and the RECT.
    handleOffset := A_PtrSize = 8 ? 24 : 20
    control := NumGet(drawItem + 0, handleOffset, "Ptr")
    if (control != picker.list)
        return
    index := NumGet(drawItem + 0, 8, "UInt") + 1
    selected := NumGet(drawItem + 0, 16, "UInt") & 1
    dc := NumGet(drawItem + 0, handleOffset + A_PtrSize, "Ptr")
    rect := drawItem + handleOffset + 2 * A_PtrSize
    skill := picker.visible[index]
    label := skill != "" ? "$" skill : (index = 1 ? picker.emptyText : "")
    surface := 0x292C2E
    fill := selected && skill != "" ? 0x444841 : surface
    ink := skill != "" ? 0xE4E9EC : 0xAFB6C0
    PaintCodexPickerControl(control, dc, rect, label, fill, ink, surface, 10)
    return 1
}

DrawCodexSkillPickerButton(wParam, notice, message, hwnd) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    if (hwnd != picker.window)
        return

    ; NM_CUSTOMDRAW / CDDS_PREPAINT. The native button keeps its input behavior.
    headerSize := A_PtrSize = 8 ? 24 : 12
    if (NumGet(notice + 0, 2 * A_PtrSize, "Int") != -12 || NumGet(notice + 0, headerSize, "UInt") != 1)
        return
    control := NumGet(notice + 0, 0, "Ptr")
    if (!FindCodexSkillIndex(picker.buttons, control))
        return

    dcOffset := headerSize + A_PtrSize
    rect := notice + dcOffset + A_PtrSize
    state := NumGet(rect + 0, 16 + A_PtrSize, "UInt")
    disabled := !DllCall("IsWindowEnabled", "Ptr", control)
    hovered := state & 0x40
    focused := DllCall("GetFocus", "Ptr") = control
    activeTab := control = (picker.inFavoritesView ? picker.favoritesTab : picker.allTab)
    primary := control = picker.insertButton && !disabled
    surface := 0x212324
    fill := primary ? (hovered ? 0xB9DCCF : 0xADCABD) : (activeTab || hovered ? 0x403D37 : 0x2D2C2A)
    deleting := control = picker.deleteButton && !disabled
    if (deleting && hovered)
        fill := 0x3C373F
    ink := primary ? 0x202622 : (disabled ? 0x8C8984 : (deleting ? 0xA7B3EC : 0xE4E9EC))
    VarSetCapacity(label, 128 * 2, 0)
    DllCall("GetWindowTextW", "Ptr", control, "Ptr", &label, "Int", 128)
    dc := NumGet(notice + 0, dcOffset, "Ptr")
    PaintCodexPickerControl(control, dc, rect, StrGet(&label, "UTF-16"), fill, ink, surface, 0, focused)
    return 4  ; CDRF_SKIPDEFAULT
}

PaintCodexPickerControl(control, dc, bounds, text, fill, ink, surface, padding, focused := false) {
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

    if (text != "") {
        font := DllCall("SendMessageW", "Ptr", control, "UInt", 0x0031, "Ptr", 0, "Ptr", 0, "Ptr")  ; WM_GETFONT
        if (font)
            DllCall("gdi32\SelectObject", "Ptr", dc, "Ptr", font, "Ptr")
        DllCall("gdi32\SetBkMode", "Ptr", dc, "Int", 1)
        DllCall("gdi32\SetTextColor", "Ptr", dc, "UInt", ink)
        VarSetCapacity(textRect, 16)
        NumPut(left + Round(padding * A_ScreenDPI / 96), textRect, 0, "Int")
        NumPut(top, textRect, 4, "Int")
        NumPut(right - (padding ? 6 : 0), textRect, 8, "Int")
        NumPut(bottom, textRect, 12, "Int")
        flags := 0x8824 | (padding ? 0 : 1)  ; DT_END_ELLIPSIS | DT_NOPREFIX | DT_SINGLELINE | DT_VCENTER
        DllCall("DrawTextW", "Ptr", dc, "WStr", text, "Int", -1, "Ptr", &textRect, "UInt", flags)
    }
    DllCall("gdi32\RestoreDC", "Ptr", dc, "Int", context)
}

ShowFavoriteCodexSkills() {
    SetCodexSkillPickerView(true)
}

ShowAllCodexSkills() {
    SetCodexSkillPickerView(false)
}

SetCodexSkillPickerView(favoritesOnly) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    if (picker.inFavoritesView = favoritesOnly)
        return
    picker.inFavoritesView := favoritesOnly
    RefreshCodexSkillPicker()
    for _, tab in [picker.favoritesTab, picker.allTab]
        DllCall("InvalidateRect", "Ptr", tab, "Ptr", 0, "Int", 0)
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

RefreshCodexSkillPicker() {
    global CodexSkillPicker
    picker := CodexSkillPicker
    selectedSkill := GetSelectedCodexSkill()
    GuiControlGet, search, CodexSkillPicker:, % picker.search
    favoritesOnly := picker.inFavoritesView
    search := LTrim(Trim(search), "$")
    rows := ""
    selectedRow := 1
    picker.visible := []
    skills := favoritesOnly ? picker.favorites : picker.skills

    for _, skill in skills {
        if ((favoritesOnly && !FindCodexSkillIndex(picker.skills, skill)) || (search != "" && !InStr(skill, search)))
            continue
        picker.visible.Push(skill)
        rows .= "|$" skill
        if (skill = selectedSkill)
            selectedRow := picker.visible.Length()
    }
    picker.emptyText := rows != "" ? "" : (search != "" ? "No matching skills" : "No skills here yet")
    GuiControl, CodexSkillPicker:, % picker.list, % rows != "" ? rows : "|" picker.emptyText
    if (picker.visible.Length())
        GuiControl, CodexSkillPicker:Choose, % picker.list, %selectedRow%
    ChooseCodexSkillPickerItem()
}

FindCodexSkillIndex(skills, skill) {
    for index, name in skills {
        if (name = skill)
            return index
    }
    return 0
}

GetSelectedCodexSkillRow() {
    global CodexSkillPicker
    GuiControlGet, row, CodexSkillPicker:, % CodexSkillPicker.list
    return row + 0
}

GetSelectedCodexSkill() {
    global CodexSkillPicker
    return CodexSkillPicker.visible[GetSelectedCodexSkillRow()]
}

ChooseCodexSkillPickerItem() {
    global CodexSkillPicker
    picker := CodexSkillPicker
    row := GetSelectedCodexSkillRow()
    skill := picker.visible[row]
    state := skill = "" ? "Disable" : "Enable"
    GuiControl, CodexSkillPicker:%state%, % picker.insertButton
    GuiControl, CodexSkillPicker:%state%, % picker.favoriteButton
    deleteState := GetCodexSkillDeletionPaths(skill).Length() ? "Enable" : "Disable"
    GuiControl, CodexSkillPicker:%deleteState%, % picker.deleteButton
    GuiControl, CodexSkillPicker:, % picker.favoriteButton, % FindCodexSkillIndex(picker.favorites, skill) ? "Remove favorite" : "Add favorite"
    upState := picker.inFavoritesView && row > 1 ? "Enable" : "Disable"
    downState := picker.inFavoritesView && row && row < picker.visible.Length() ? "Enable" : "Disable"
    GuiControl, CodexSkillPicker:%upState%, % picker.moveUpButton
    GuiControl, CodexSkillPicker:%downState%, % picker.moveDownButton
    if (A_GuiEvent = "DoubleClick")
        InsertCodexSkill()
}

ToggleCodexSkillFavorite() {
    global CodexSkillPicker
    picker := CodexSkillPicker
    skill := GetSelectedCodexSkill()
    if (skill = "")
        return
    favorites := picker.favorites.Clone()
    position := FindCodexSkillIndex(favorites, skill)
    if (position)
        favorites.RemoveAt(position)
    else
        favorites.Push(skill)
    SaveCodexSkillFavorites(favorites)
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

DeleteSelectedCodexSkill() {
    global CodexSkillPicker
    picker := CodexSkillPicker
    skill := GetSelectedCodexSkill()
    paths := GetCodexSkillDeletionPaths(skill)
    if (picker.deleting || !paths.Length())
        return

    picker.deleting := true
    try {
        message := "Move $" skill " to the Recycle Bin?`n`n"
        for _, folder in paths
            message .= folder "`n"
        Gui, CodexSkillPicker:+OwnDialogs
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
            recycled := RecycleCodexSkillFolders(picker.window, paths)
        catch
            recycled := false

        picker.skills := GetInstalledCodexSkillNames()
        position := FindCodexSkillIndex(picker.favorites, skill)
        if (position && !FindCodexSkillIndex(picker.skills, skill)) {
            favorites := picker.favorites.Clone()
            favorites.RemoveAt(position)
            if (!SaveCodexSkillFavorites(favorites))
                RefreshCodexSkillPicker()
        }
        else
            RefreshCodexSkillPicker()
        WinActivate, % "ahk_id " picker.window
        GuiControl, CodexSkillPicker:Focus, % picker.list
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
    MoveCodexSkillFavorite(-1)
}

MoveCodexSkillDown() {
    MoveCodexSkillFavorite(1)
}

MoveCodexSkillFavorite(direction) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    row := GetSelectedCodexSkillRow()
    neighbor := row + direction
    if (!picker.inFavoritesView || !row || neighbor < 1 || neighbor > picker.visible.Length())
        return

    skill := picker.visible[row]
    favorites := picker.favorites.Clone()
    from := FindCodexSkillIndex(favorites, skill)
    to := FindCodexSkillIndex(favorites, picker.visible[neighbor])
    favorites[from] := favorites[to]
    favorites[to] := skill
    if (SaveCodexSkillFavorites(favorites))
        GuiControl, CodexSkillPicker:Focus, % picker.list
}

SaveCodexSkillFavorites(favorites) {
    global CodexSkillPicker
    picker := CodexSkillPicker
    savedFavorites := ""
    for _, name in favorites
        savedFavorites .= (savedFavorites = "" ? "" : ",") name
    IniWrite, %savedFavorites%, % picker.settingsPath, Favorites, Skills
    if (ErrorLevel) {
        MsgBox, 16, Codex Skills, Could not save favorites.
        return false
    }

    picker.favorites := favorites
    RefreshCodexSkillPicker()
    return true
}

SaveCodexSkillInsertPreference() {
    global CodexSkillPicker
    picker := CodexSkillPicker
    GuiControlGet, pressEnter, CodexSkillPicker:, % picker.pressEnterCheckbox
    IniWrite, %pressEnter%, % picker.settingsPath, Picker, PressEnterAfterInsert
    if (ErrorLevel) {
        Gui, CodexSkillPicker:+OwnDialogs
        MsgBox, 48, Codex Skills, Could not save the Enter preference.
    }
}

InsertCodexSkill() {
    global CodexSkillPicker
    picker := CodexSkillPicker
    skill := GetSelectedCodexSkill()
    if (skill = "")
        return

    GuiControlGet, pressEnter, CodexSkillPicker:, % picker.pressEnterCheckbox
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
    Gui, CodexSkillPicker:Destroy
    OnMessage(0x002B, Func("DrawCodexSkillPickerRow"), 0)
    OnMessage(0x004E, Func("DrawCodexSkillPickerButton"), 0)
    CodexSkillPicker := {}
}

ShowTypeClipboardHotkeys() {
    help =
    (LTrim
    TypeClipboard F-key helpers

    F1 = pick a favorite Codex skill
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




