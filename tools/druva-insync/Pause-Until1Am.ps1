# Run from an unlocked Windows desktop while a Druva backup is in progress.
# Set Druva's Pause Duration to 12 hours so the client can resume on its own if this task is missed.
[CmdletBinding()]
param(
    [ValidateSet('Pause', 'Check', 'Resume', 'Plan')]
    [string] $Action = 'Pause',
    [string] $ResumeTarget
)

$ErrorActionPreference = 'Stop'
$pauseLimit = [TimeSpan]::FromHours(12)
$resumeGracePeriod = [TimeSpan]::FromHours(1)

function Get-NextOneAm([datetime] $Now) {
    $oneAm = $Now.Date.AddHours(1)
    if ($oneAm -le $Now) { $oneAm = $oneAm.AddDays(1) }
    return $oneAm
}

$resumeAt = Get-NextOneAm (Get-Date)
if ($Action -eq 'Plan') { return $resumeAt }

. (Join-Path $PSScriptRoot 'DruvaTray.ps1')

function Invoke-CapturedResume($Target) {
    $now = (Get-Date).ToFileTimeUtc()
    if ($now -lt $Target.ResumeAt -or $now -ge $Target.ExpiresAt) { return $false }
    # The enabled tray command was captured after pausing. Use it only on that same agent instance.
    $agent = Get-DruvaAgent $Target.ProcessId
    if (!$agent -or $agent.StartTime.ToFileTimeUtc() -ne $Target.Started) { return $false }
    $window = [IntPtr] $Target.Window
    [uint32] $ownerId = 0
    [DruvaTray]::GetWindowThreadProcessId($window, [ref] $ownerId) | Out-Null
    if ($ownerId -ne $Target.ProcessId) { return $false }
    Send-WindowMessage $window $invokeCommand $Target.Command | Out-Null
    return $true
}

function Set-ResumeTask([string] $EncodedTarget, [switch] $Replace) {
    $engine = Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe'
    $arguments = '-NoProfile -WindowStyle Hidden -File "{0}" -Action Resume' -f $PSCommandPath
    if ($EncodedTarget) { $arguments += ' -ResumeTarget ' + $EncodedTarget }
    $taskAction = New-ScheduledTaskAction -Execute $engine -Argument $arguments
    $trigger = New-ScheduledTaskTrigger -Once -At $resumeAt
    $trigger.EndBoundary = $resumeAt.Add($resumeGracePeriod).ToString('yyyy-MM-ddTHH:mm:ssK')
    $principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
        -DeleteExpiredTaskAfter $resumeGracePeriod
    Register-ScheduledTask -TaskName $taskName -Action $taskAction -Trigger $trigger -Principal $principal -Settings $settings -Force:$Replace | Out-Null
}

if ($Action -eq 'Resume') {
    if ($ResumeTarget) {
        $target = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($ResumeTarget)) | ConvertFrom-Json
        Invoke-CapturedResume $target | Out-Null
    }
    else { Use-DruvaMenu 'Resume Backup' -Invoke | Out-Null }
    return
}

if ($Action -eq 'Check') {
    if (Use-DruvaMenu 'Pause Backup') { 'Pause Backup is available.' }
    elseif (Use-DruvaMenu 'Resume Backup') { 'Resume Backup is available.' }
    else { 'No active or paused backup is visible in the Druva tray menu.' }
    return
}

if (($resumeAt - (Get-Date)) -gt $pauseLimit) {
    throw 'Run after 1 PM so the next 1 AM is within the client''s 12-hour pause limit.'
}

if (!(Use-DruvaMenu 'Pause Backup')) { throw 'Druva is not running a backup you can pause.' }
$taskName = 'Druva inSync resume at 1 AM ' + $resumeAt.ToString('yyyy-MM-dd')
Set-ResumeTask
try {
    if (!(Use-DruvaMenu 'Pause Backup' -Invoke)) { throw 'The backup finished before it could be paused.' }
} catch {
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
    throw
}

Start-Sleep -Milliseconds 600
$resume = Use-DruvaMenu 'Resume Backup'
if (!$resume) { throw 'The resume task is registered, but the client has not confirmed the pause.' }
$resume | Add-Member -NotePropertyName ResumeAt -NotePropertyValue $resumeAt.ToFileTimeUtc()
$resume | Add-Member -NotePropertyName ExpiresAt -NotePropertyValue $resumeAt.Add($resumeGracePeriod).ToFileTimeUtc()
$encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(($resume | ConvertTo-Json -Compress)))
Set-ResumeTask $encoded -Replace
'Druva is paused. Resume is scheduled for {0:yyyy-MM-dd h:mm tt} local time.' -f $resumeAt
