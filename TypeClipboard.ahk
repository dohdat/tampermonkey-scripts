#NoEnv  ; Recommended for performance and compatibility with future AutoHotkey releases.
; #Warn  ; Enable warnings to assist with detecting common errors.
SendMode Event  ; Recommended for new scripts due to its superior speed and reliability.
SetWorkingDir %A_ScriptDir%  ; Ensures a consistent starting directory.
setkeydelay 70

^`::GoTo, CMD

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

; F1: copy selection → jump to end → insert print/console.log depending on site → Ctrl+Alt+F
F1::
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
    Send, #+s  ; Simulate Win + Shift + S
    return

F3::
{
    SendMode Input
    WinGetActiveTitle, activeTitle

    ; Check if title contains Slack or Splunk
    if (InStr(activeTitle, "Slack") or InStr(activeTitle, "Splunk"))
    {
        Hotkey, ^+c, Off  ; Temporarily disable remap
        Send ^+c          ; Send Ctrl+Shift+C as-is
        Sleep, 100        ; Short delay to allow send
        Hotkey, ^+c, On   ; Re-enable remap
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
F19::DllCall("LockWorkStation")  ; F19 locks the screen







LButton::
CoordMode, Mouse, Screen
MouseGetPos, vPosX, vPosY, hWnd

WinGetClass, vWinClass, ahk_id %hWnd%

if vWinClass not in BaseBar,#32768,Shell_TrayWnd,WorkerW,Progman,DV2ControlHost
{
SendMessage, 0x84, 0, vPosX|(vPosY<<16), , ahk_id %hWnd% ;WM_NCHITTEST
vNCHITTEST := ErrorLevel ;(8 min, 9 max, 20 close)
;ToolTip %vNCHITTEST%

if (vNCHITTEST = 20)
{
WinMinimize, ahk_id %hWnd%
Return
}
}

SendInput {LButton Down}
KeyWait, LButton
SendInput {LButton Up}
Return

; Alt/Ctrl remaps.
*!t::Send, ^t  ; Alt+T → Ctrl+T (Open new tab)
*!w::Send, ^w  ; Alt+W → Ctrl+W (Close tab)
*!c::Send, ^c  ; Alt+C → Ctrl+C (Copy)
*!v::Send, ^v  ; Alt+V → Ctrl+V (Paste)
*!x::Send, ^x  ; Alt+X → Ctrl+X (Cut)
*!f::Send, ^f  ; Alt+F → Ctrl+F (Find)
*!z::Send, ^z  ; Alt+Z → Ctrl+Z (Undo)
*!a::Send, ^a  ; Alt+A → Ctrl+A (Select All)
!Up::Send, ^{Up} ; Alt + Up → Ctrl + Up
!+r::Send, ^+r  ; Alt+Shift+R → Ctrl+Shift+R
!Down::Send, ^{Down} ; Alt + Down → Ctrl + Down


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



*!p::Send, ^p  ; Alt+P → Ctrl+P (Print)
*!y::Send, ^y  ; Alt+Y → Ctrl+Y (Redo)
*!n::Send, ^n  ; Alt+N → Ctrl+N (New file/tab)
*!o::Send, ^o  ; Alt+O → Ctrl+O (Open file)
*!r::Send, ^r  ; Alt+R → Ctrl+R (Refresh/Reload)
*!l::Send, ^l  ; Alt+L → Ctrl+L (Focus address bar in browser)
*!d::Send, ^d  ; Alt+D → Ctrl+D (Bookmark page)
*!e::Send, ^e  ; Alt+E → Ctrl+E (Search in some applications)
*!b::Send, ^b  ; Alt+B → Ctrl+B (Bold in text editors)
*!u::Send, ^u  ; Alt+U → Ctrl+U (Underline in text editors)
*!i::Send, ^i  ; Alt+I → Ctrl+I (Italic in text editors)
*!/::Send, ^/  ; Alt+/ → Ctrl+/ (Comment in code editors)

*!'::
Send, ^!f       ; Ctrl + Alt + F
Send, ^'        ; Ctrl + '
;Send, !+f       ; Alt + Shift + F

return

; ^+c::Send, !+c  ; Ctrl+Shift+C → Alt+Shift+C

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


*!+t::Send, ^+t  ; Alt+Shift+T → Ctrl+Shift+T (Reopen closed tab)
*!+n::Send, ^+n  ; Alt+Shift+N → Ctrl+Shift+N (New incognito window/private window)
*!+p::Send, ^+p  ; Alt+Shift+P → Ctrl+Shift+P (Private browsing in some browsers)
*!+s::Send, ^+s  ; Alt+Shift+S → Ctrl+Shift+S (Save As)
*!+esc::Send, ^+esc  ; Alt+Shift+Esc → Ctrl+Shift+Esc (Open Task Manager)
*!+del::Send, ^+del  ; Alt+Shift+Del → Ctrl+Shift+Del (Clear browsing data)
*!+tab::Send, ^+tab  ; Alt+Shift+Tab → Ctrl+Shift+Tab (Switch to previous tab)
*!+l::Send, ^+l  ; Alt+Shift+L → Ctrl+Shift+L (Lock screen on some systems)
*!+o::Send, ^+o  ; Alt+Shift+O → Ctrl+Shift+O (Open bookmarks in Chrome)
*!+d::Send, ^+d  ; Alt+Shift+D → Ctrl+Shift+D

!WheelUp::Send, ^{WheelUp}  ; Alt + Scroll Up -> Ctrl + Scroll Up (Zoom In)
!WheelDown::Send, ^{WheelDown}  ; Alt + Scroll Down -> Ctrl + Scroll Down (Zoom Out)

*!1::Send, #{Left}  ; Alt+1 → LWin+Left (Switch desktop left)
*!2::Send, #{Right} ; Alt+2 → LWin+Right (Switch desktop right)

; F16 → Ctrl+Shift+S
F16::Send, ^+s

; F17 → Ctrl+\ 
F17::Send, ^\

; F18 → Ctrl plus Shift plus E
F18::Send, ^+e

#If WinActive("ahk_exe WindowsTerminal.exe") || WinActive("ahk_exe powershell.exe") || WinActive("ahk_exe pwsh.exe")

!+v::Send, !v  ; Alt+Shift+V → Alt+V for PowerShell image paste

#If

#If WinExist("ahk_exe PhantomLens.exe")

+Up::Send !{Up}
+Down::Send !{Down}

!+q::
    MsgBox, 4, Confirm, Closing PhantomLens?
    IfMsgBox, Yes
    {
        WinClose, ahk_exe PhantomLens.exe
    }
return

#If






