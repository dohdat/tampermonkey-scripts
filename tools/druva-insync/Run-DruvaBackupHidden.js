var shell = new ActiveXObject("WScript.Shell");
var files = new ActiveXObject("Scripting.FileSystemObject");
var engine = files.BuildPath(files.GetSpecialFolder(1).Path, "WindowsPowerShell\\v1.0\\powershell.exe");
shell.CurrentDirectory = files.GetParentFolderName(WScript.ScriptFullName);

// Start PowerShell with its window hidden and return its exit code to Task Scheduler.
WScript.Quit(shell.Run('"' + engine + '" -NoProfile -File ".\\Schedule-DruvaBackup.ps1" -Action Run', 0, true));
