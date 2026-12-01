// Run with wscript.exe. The review URL stays out of shell command parsing.
if (WScript.Arguments.length !== 1) {
  WScript.Quit(2);
}

var shell = new ActiveXObject("WScript.Shell");
var files = new ActiveXObject("Scripting.FileSystemObject");
var environment = shell.Environment("PROCESS");
environment.Item("CODEX_REVIEW_PROTOCOL_URL") = WScript.Arguments.Item(0);
shell.CurrentDirectory = files.GetParentFolderName(WScript.ScriptFullName);

WScript.Quit(shell.Run("node.exe codex-review-launcher.js --protocol-env", 0, true));
