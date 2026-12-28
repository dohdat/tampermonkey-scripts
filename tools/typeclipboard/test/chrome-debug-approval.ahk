#NoEnv
#SingleInstance Off
#Include %A_LineFile%\..\..\ChromeDebugApproval.ahk

ResetTest()
Tick(4000)
Assert(ChromeDebugApproval.chromePid = 42, "keep waiting when Chrome opens the prompt later than three seconds")
currentDialog := 101
Tick(4100)
readyAt := ChromeDebugApproval.invokeAfter
Tick(readyAt - 1)
Assert(!attempts.Length(), "respect the click guard after the prompt opens")
Tick(readyAt)
Assert(attempts.Length() = 1, "try the verified prompt once its button can be ready")
ready := true
Tick(readyAt + 100)
Assert(attempts.Length() = 2, "retry when the same button becomes available")
Tick(readyAt + 200)
Assert(attempts.Length() = 2, "give a successful invocation time to close the prompt")
currentDialog := 102
Tick(readyAt + 600)
Assert(attempts.Length() = 2 && !ChromeDebugApproval.chromePid, "never reuse approval for a different dialog")

ResetTest()
currentDialog := 101
ready := true
Tick(100)
readyAt := ChromeDebugApproval.invokeAfter
Tick(readyAt)
Tick(readyAt + 550)
Tick(readyAt + 1100)
Assert(attempts.Length() = 2 && !ChromeDebugApproval.chromePid, "stop after a second invocation on the original prompt")

ResetTest()
currentDialog := 101
Tick(100)
Tick(ChromeDebugApproval.expiresAt)
Assert(!attempts.Length() && !ChromeDebugApproval.chromePid, "never act after the dialog deadline")

ResetTest()
currentDialog := -1
Tick(100)
Assert(!attempts.Length() && !ChromeDebugApproval.chromePid, "disarm if multiple prompts are visible")

ResetTest()
currentDialog := 101
Tick(6000)
Assert(!attempts.Length() && !ChromeDebugApproval.chromePid, "ignore prompts after the connection window expires")

FileAppend, Chrome debugging approval tests passed.`n, *
ExitApp, 0

ResetTest() {
    global ChromeDebugApproval, currentDialog, ready, attempts
    ChromeDebugApproval := {chromePid: 42, expiresAt: 6000, pendingHwnd: 0, invokeCount: 0}
    currentDialog := 0
    ready := false
    attempts := []
}

Tick(now) {
    AdvanceChromeDebugApproval(now, Func("FindTestDialog"), Func("IsTestDialog"), Func("ApproveTestDialog"))
}

FindTestDialog(chromePid) {
    global currentDialog
    Assert(chromePid = 42, "look up windows only for the armed browser")
    return currentDialog
}

IsTestDialog(hwnd, chromePid) {
    global currentDialog
    return chromePid = 42 && hwnd = currentDialog
}

ApproveTestDialog(hwnd, chromePid) {
    global ready, attempts
    Assert(chromePid = 42 && hwnd = 101, "invoke only the original Chrome dialog")
    attempts.Push(hwnd)
    return ready
}

Assert(passed, description) {
    if !passed {
        FileAppend, % "Failed: " description "`n", **
        ExitApp, 1
    }
}
