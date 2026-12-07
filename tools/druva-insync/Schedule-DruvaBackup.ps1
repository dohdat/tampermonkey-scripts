[CmdletBinding()]
param(
    [ValidateSet('Install', 'Run', 'Status')]
    [string] $Action = 'Install'
)

$ErrorActionPreference = 'Stop'
$taskName = 'Druva inSync overnight backups'
$nextCheckTriggerId = 'DruvaNextCheck'
$installDirectory = Join-Path $env:LOCALAPPDATA 'DruvaBackupSchedule'
$stateFile = Join-Path $installDirectory 'state.json'
$clientLog = Join-Path $env:ProgramData ('Druva\inSync4\users\{0}\logs\inSyncClient.log' -f $env:USERNAME)
$backupIntervalHours = 2
$nativePauseHours = 12

function Get-BackupWindow([datetime] $Now) {
    $opensAt = $Now.Date.AddHours(1)
    $closesAt = $Now.Date.AddHours(7)
    return [pscustomobject]@{
        IsOpen = $Now -ge $opensAt -and $Now -lt $closesAt
        OvernightStartsAt = if ($Now -lt $opensAt) { $opensAt } else { $opensAt.AddDays(1) }
        MorningCheckAt = if ($Now -lt $closesAt) { $closesAt } else { $closesAt.AddDays(1) }
    }
}

function Get-NextDruvaCheck([datetime] $Now, $Window, $Status) {
    if ($Window.IsOpen) { return $Window.MorningCheckAt }
    $next = $Now.AddHours($backupIntervalHours)
    if ($Status.Status -eq 'Idle') {
        $expected = $Status.ObservedAt.AddHours($backupIntervalHours)
        if ($expected -gt $Now) { $next = $expected }
    }
    if ($next -lt $Window.OvernightStartsAt) { return $next }
    return $Window.MorningCheckAt
}

function Get-PausedCheckTime([datetime] $PausedAt, $Window) {
    # Client log timestamps are kept to the second. Check just after the native timer expires.
    $next = $PausedAt.AddHours($nativePauseHours).AddSeconds(2)
    if ($next -lt $Window.OvernightStartsAt) { return $next }
    return $Window.MorningCheckAt
}

function Read-DruvaBackupStatus([string] $Text) {
    $pattern = '(?m)^\[(?<time>\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}),\d+\] \[(?:INFO|WARNING)\] (?:(?<pause>inSync is paused\.)|(?<paused>Failed to start scheduled backup\. client is paused\.)|(?<active>Sync started at [^\r\n]+|Backup is already running\.|Shcheduled backup triggred|resuming backup as pause interval expired)|(?<idle>Finished backup cycle\.))\r?$'
    $events = [regex]::Matches($Text, $pattern)
    if (!$events.Count) { return }
    $latest = $events[$events.Count - 1]
    $status = 'Paused'
    if ($latest.Groups['active'].Success) { $status = 'Active' }
    if ($latest.Groups['idle'].Success) { $status = 'Idle' }
    $lastPause = $events | Where-Object { $_.Groups['pause'].Success } | Select-Object -Last 1
    $observedAt = [datetime]::ParseExact($latest.Groups['time'].Value, 'yyyy-MM-dd HH:mm:ss',
        [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AssumeLocal)
    $pausedAt = $null
    if ($lastPause) {
        $pausedAt = [datetime]::ParseExact($lastPause.Groups['time'].Value, 'yyyy-MM-dd HH:mm:ss',
            [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AssumeLocal)
    }
    return [pscustomobject]@{ Status = $status; PausedAt = $pausedAt; ObservedAt = $observedAt }
}

function Get-BackupLogState {
    $file = Get-Item -LiteralPath $clientLog -ErrorAction SilentlyContinue
    if (!$file) { return [pscustomobject]@{ Status = 'Unknown' } }
    # Druva rotates this log. Check the preceding file when the new one has no status entry yet.
    $previous = Get-ChildItem -LiteralPath $file.DirectoryName -Filter 'inSyncClient.*.log' -File |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
    foreach ($logFile in @($file; if ($previous) { $previous })) {
        try {
            $stream = [IO.File]::Open($logFile.FullName, [IO.FileMode]::Open, [IO.FileAccess]::Read,
                ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
        } catch [IO.FileNotFoundException] {
            continue
        }
        try {
            $count = [int] [Math]::Min(512KB, $stream.Length)
            $bytes = New-Object byte[] $count
            $stream.Seek(-$count, [IO.SeekOrigin]::End) | Out-Null
            $read = $stream.Read($bytes, 0, $count)
        } finally { $stream.Dispose() }
        $result = Read-DruvaBackupStatus ([Text.Encoding]::UTF8.GetString($bytes, 0, $read))
        if ($result) { return $result }
    }
    return [pscustomobject]@{ Status = 'Unknown' }
}

function Read-ScheduleState {
    if (Test-Path -LiteralPath $stateFile) {
        return Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json |
            Select-Object LastPausedAt, NextCheckAt, NativePauseUntil, LastCheckedAt, LastResult
    }
    return [pscustomobject]@{
        LastPausedAt = $null; NextCheckAt = $null; NativePauseUntil = $null
        LastCheckedAt = $null; LastResult = $null
    }
}

function Save-ScheduleState($State) {
    $temporary = $stateFile + '.tmp'
    [IO.File]::WriteAllText($temporary, ($State | ConvertTo-Json -Depth 4))
    if ([IO.File]::Exists($stateFile)) { [IO.File]::Replace($temporary, $stateFile, [NullString]::Value) }
    else { [IO.File]::Move($temporary, $stateFile) }
}

function Record-Pause($State, [datetime] $PausedAt) {
    $State.LastPausedAt = $PausedAt.ToString('o')
    $State.NativePauseUntil = $PausedAt.AddHours($nativePauseHours).ToString('o')
}

function Set-BackupCheckTrigger([datetime] $NextCheckAt) {
    $task = Get-ScheduledTask -TaskName $taskName
    $existing = $task.Triggers | Where-Object Id -eq $nextCheckTriggerId
    $clock = $NextCheckAt.TimeOfDay
    $useOneTimeTrigger = $NextCheckAt -gt (Get-Date) -and $clock -ne [TimeSpan]::FromHours(7)
    if (!$useOneTimeTrigger -and !$existing) { return }

    $triggers = @($task.Triggers | Where-Object Id -ne $nextCheckTriggerId)
    if ($useOneTimeTrigger) {
        $boundary = $NextCheckAt.ToString('yyyy-MM-ddTHH:mm:ssK')
        if ($existing -and [datetime] $existing.StartBoundary -eq [datetime] $boundary) { return }
        $next = New-ScheduledTaskTrigger -Once -At $NextCheckAt
        $next.Id = $nextCheckTriggerId
        $next.StartBoundary = $boundary
        $triggers += $next
    }
    Set-ScheduledTask -TaskName $taskName -Trigger $triggers | Out-Null
}

function Install-BackupSchedule {
    New-Item -ItemType Directory -Path $installDirectory -Force | Out-Null
    $launcherName = 'Run-DruvaBackupHidden.js'
    if ($PSScriptRoot -ne $installDirectory) {
        $sourceFiles = $PSCommandPath,(Join-Path $PSScriptRoot 'DruvaTray.ps1'),(Join-Path $PSScriptRoot $launcherName)
        Copy-Item -LiteralPath $sourceFiles -Destination $installDirectory -Force
    }
    $now = Get-Date
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $hostPath = Join-Path ([Environment]::SystemDirectory) 'wscript.exe'
    $launcher = Join-Path $installDirectory $launcherName
    $taskAction = New-ScheduledTaskAction -Execute $hostPath -Argument ('//B //NoLogo "{0}"' -f $launcher)
    $signIn = New-ScheduledTaskTrigger -AtLogOn -User $identity
    $sessionTriggerClass = Get-CimClass -Namespace Root/Microsoft/Windows/TaskScheduler -ClassName MSFT_TaskSessionStateChangeTrigger
    $unlock = New-CimInstance -CimClass $sessionTriggerClass -ClientOnly -Property @{
        StateChange = [uint32] 8; UserId = $identity; Enabled = $true # SessionUnlock
    }
    $day = New-ScheduledTaskTrigger -Daily -At $now.Date.AddHours(7)
    $day.StartBoundary = $now.Date.AddHours(7).ToString('s')
    $principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
        -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::FromMinutes(2)) `
        -RestartInterval ([TimeSpan]::FromMinutes(1)) -RestartCount 2
    Register-ScheduledTask -TaskName $taskName -Action $taskAction -Trigger $signIn,$unlock,$day `
        -Principal $principal -Settings $settings -Force | Out-Null
    Start-ScheduledTask -TaskName $taskName
    Get-ScheduledTaskInfo -TaskName $taskName | Select-Object NextRunTime
}

function Invoke-DruvaPause {
    $lastError = $null
    $firstAttemptAt = (Get-Date).AddSeconds(-1)
    $issuedAt = $null
    # Explorer and the agent can take a few seconds to settle after sign-in or unlocking.
    foreach ($delay in 0, 1, 2, 4, 8, 15) {
        if ($delay) { Start-Sleep -Seconds $delay }
        if ((Get-BackupWindow (Get-Date)).IsOpen) { return }
        try {
            $status = Get-BackupLogState
            if ($status.Status -eq 'Paused') {
                $pausedAt = if ($status.PausedAt) { $status.PausedAt } else { $issuedAt }
                return [pscustomobject]@{ PausedAt = $pausedAt; AlreadyPaused = !$issuedAt }
            }
            if ($status.Status -eq 'Idle') {
                if ($status.ObservedAt -ge $firstAttemptAt) { return }
                continue
            }
            if ($issuedAt) { continue }

            $attemptedAt = Get-Date
            $menuItem = Use-DruvaMenu 'Pause Backup' -Invoke -ReadOnlyLabel 'Resume Backup'
            if ($menuItem.Label -eq 'Resume Backup') {
                return [pscustomobject]@{ PausedAt = $null; AlreadyPaused = $true }
            }
            if ($menuItem) {
                $issuedAt = $attemptedAt
                Start-Sleep -Milliseconds 350
                $status = Get-BackupLogState
                if ($status.Status -eq 'Paused' -or (Use-DruvaMenu 'Resume Backup')) {
                    $pausedAt = if ($status.Status -eq 'Paused' -and $status.PausedAt) { $status.PausedAt } else { $issuedAt }
                    return [pscustomobject]@{ PausedAt = $pausedAt; AlreadyPaused = $false }
                }
                throw 'Druva has not confirmed the pause.'
            }
            $lastError = $null
        } catch {
            $lastError = $_
        }
    }
    if ($lastError) { throw $lastError }
}

function Run-BackupSchedule {
    $state = Read-ScheduleState
    $now = Get-Date
    $window = Get-BackupWindow $now
    $state.LastCheckedAt = $now.ToString('o')
    try {
        if ($window.IsOpen) {
            $state.NextCheckAt = $window.MorningCheckAt.ToString('o')
            $state.LastResult = 'Waiting for morning pause checks.'
            return
        }

        $state.NextCheckAt = (Get-NextDruvaCheck $now $window $null).ToString('o')
        $status = Get-BackupLogState
        $state.NextCheckAt = (Get-NextDruvaCheck $now $window $status).ToString('o')
        if ($status.Status -eq 'Idle' -and $now -lt $status.ObservedAt.AddHours($backupIntervalHours)) {
            $state.LastResult = 'Waiting for the next backup.'
            return
        }

        if ($status.Status -eq 'Paused') {
            $pause = [pscustomobject]@{ PausedAt = $status.PausedAt; AlreadyPaused = $true }
        } else {
            if (!(Get-Command Use-DruvaMenu -ErrorAction SilentlyContinue)) {
                . (Join-Path $PSScriptRoot 'DruvaTray.ps1')
            }
            $pause = Invoke-DruvaPause
        }
        if (!$pause) {
            $now = Get-Date
            $window = Get-BackupWindow $now
            $status = Get-BackupLogState
            $state.NextCheckAt = (Get-NextDruvaCheck $now $window $status).ToString('o')
            $state.LastResult = 'Waiting for the next backup.'
            return
        }
        if ($pause.PausedAt -and (!$state.LastPausedAt -or $pause.PausedAt -gt [datetime] $state.LastPausedAt)) {
            Record-Pause $state $pause.PausedAt
        }
        if ($state.LastPausedAt) {
            $next = Get-PausedCheckTime ([datetime] $state.LastPausedAt) $window
            # An estimated expiry can pass while Druva still reports a pause.
            if ($next -gt (Get-Date)) { $state.NextCheckAt = $next.ToString('o') }
        }
        $state.LastResult = if ($pause.AlreadyPaused) { 'Waiting for the current pause to expire.' } else { 'Paused backup.' }
    } catch {
        $state.LastResult = $_.Exception.Message
        throw
    } finally {
        Save-ScheduleState $state
        if ($state.NextCheckAt) { Set-BackupCheckTrigger ([datetime] $state.NextCheckAt) }
    }
}

switch ($Action) {
    'Install' { Install-BackupSchedule }
    'Run' { Run-BackupSchedule }
    'Status' { Read-ScheduleState | Select-Object LastPausedAt, NativePauseUntil, NextCheckAt, LastCheckedAt, LastResult }
}
