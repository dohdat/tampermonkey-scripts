@echo off
setlocal

set "LAUNCHER=%~dp0codex-review-launcher.cmd"

reg add "HKCU\Software\Classes\codex-review" /ve /d "URL:Codex Review Protocol" /f >nul
reg add "HKCU\Software\Classes\codex-review" /v "URL Protocol" /d "" /f >nul
reg add "HKCU\Software\Classes\codex-review\DefaultIcon" /ve /d "\"%SystemRoot%\System32\SHELL32.dll\",1" /f >nul
reg add "HKCU\Software\Classes\codex-review\shell\open\command" /ve /d "\"%LAUNCHER%\" \"%%1\"" /f >nul

echo Registered codex-review:// for the current user.
echo Launcher: %LAUNCHER%
