@echo off
setlocal

set "NODE14_HOME=C:\Users\datd\AppData\Local\nvm\v14.21.3"
set "NODE14_EXE=%NODE14_HOME%\node.exe"
set "NPM_CLI=%NODE14_HOME%\node_modules\npm\bin\npm-cli.js"

if not exist "%NODE14_EXE%" (
  echo Node 14 executable not found at "%NODE14_EXE%".
  exit /b 1
)

if not exist "%NPM_CLI%" (
  echo npm CLI not found at "%NPM_CLI%".
  exit /b 1
)

set "PATH=%NODE14_HOME%;%PATH%"
set "npm_config_scripts_prepend_node_path=true"

"%NODE14_EXE%" "%NPM_CLI%" %*
exit /b %ERRORLEVEL%
