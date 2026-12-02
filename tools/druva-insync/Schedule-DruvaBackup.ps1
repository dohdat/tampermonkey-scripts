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
    $next = $Now.AddHours($backupIntervalHours)
    if ($Status.Status -eq 'Idle') {
        $expected = $Status.ObservedAt.AddHours($backupIntervalHours).AddMinutes(2)
        if ($expected -gt $Now) { $next = $expected }
    }
    if ($next -lt $Window.OvernightStartsAt) { return $next }
    return $Window.MorningCheckAt
}

function Get-PausedCheckTime([datetime] $PausedAt, $Window) {
    $next = $PausedAt.AddHours($nativePauseHours).AddMinutes(1)
    if ($next -lt $Window.OvernightStartsAt) { return $next }
    return $Window.MorningCheckAt
}

function Read-DruvaBackupStatus([string] $Text) {
    $pattern = '(?m)^\[(?<time>\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}),\d+\] \[(?:INFO|WARNING)\] (?:(?<pause>inSync is paused\.)|(?<paused>Failed to start scheduled backup\. client is paused\.)|(?<active>Sync started at [^\r\n]+|Backup is already running\.|Shcheduled backup triggred)|(?<idle>Finished backup cycle\.))\r?$'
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
    if (!$file) { return [pscustomobject]@{ Status = 'Unknown'; Version = 'missing' } }
    $version = '{0}/{1}' -f $file.LastWriteTimeUtc.Ticks, $file.Length
    # Druva rotates this log. Check the preceding file when the new one has no status entry yet.
    $previous = Get-ChildItem -LiteralPath $file.DirectoryName -Filter 'inSyncClient.*.log' -File |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
    foreach ($logFile in @($file; if ($previous) { $previous })) {
        $stream = [IO.File]::Open($logFile.FullName, [IO.FileMode]::Open, [IO.FileAccess]::Read,
            ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
        try {
            $count = [int] [Math]::Min(512KB, $stream.Length)
            $bytes = New-Object byte[] $count
            $stream.Seek(-$count, [IO.SeekOrigin]::End) | Out-Null
            $read = $stream.Read($bytes, 0, $count)
        } finally { $stream.Dispose() }
        $result = Read-DruvaBackupStatus ([Text.Encoding]::UTF8.GetString($bytes, 0, $read))
        if ($result) {
            $result | Add-Member NoteProperty Version $version
            return $result
        }
    }
    return [pscustomobject]@{ Status = 'Unknown'; Version = $version }
}

function Read-ScheduleState {
    if (Test-Path -LiteralPath $stateFile) {
        return Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json |
            Select-Object LastPausedAt, NextCheckAt, NativePauseUntil, LastCheckedAt, LastResult, LastProbeVersion
    }
    return [pscustomobject]@{
        LastPausedAt = $null; NextCheckAt = $null; NativePauseUntil = $null
        LastCheckedAt = $null; LastResult = $null; LastProbeVersion = $null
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
    $installed = Join-Path $installDirectory 'Schedule-DruvaBackup.ps1'
    if ($PSCommandPath -ne $installed) {
        Copy-Item -LiteralPath $PSCommandPath,(Join-Path $PSScriptRoot 'DruvaTray.ps1') -Destination $installDirectory -Force
    }
    $now = Get-Date
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $engine = Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe'
    $taskAction = New-ScheduledTaskAction -Execute $engine -Argument ('-NoProfile -WindowStyle Hidden -File "{0}" -Action Run' -f $installed)
    $signIn = New-ScheduledTaskTrigger -AtLogOn -User $identity
    $day = New-ScheduledTaskTrigger -Daily -At $now.Date.AddHours(7)
    $day.StartBoundary = $now.Date.AddHours(7).ToString('s')
    $principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
        -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::FromMinutes(2)) `
        -RestartInterval ([TimeSpan]::FromMinutes(1)) -RestartCount 2
    Register-ScheduledTask -TaskName $taskName -Action $taskAction -Trigger $signIn,$day `
        -Principal $principal -Settings $settings -Force | Out-Null
    Start-ScheduledTask -TaskName $taskName
    Get-ScheduledTaskInfo -TaskName $taskName | Select-Object NextRunTime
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
        if ($status.Status -eq 'Paused' -and $status.PausedAt -and
            (!$state.LastPausedAt -or $status.PausedAt -gt [datetime] $state.LastPausedAt)) {
            Record-Pause $state $status.PausedAt
        }
        if ($status.Status -in @('Paused', 'Unknown') -and $state.NativePauseUntil -and
            $now -lt [datetime] $state.NativePauseUntil) {
            $state.NextCheckAt = (Get-PausedCheckTime ([datetime] $state.LastPausedAt) $window).ToString('o')
            $state.LastResult = 'Waiting for the current pause to expire.'
            return
        }
        if ($status.Status -eq 'Idle' -or $status.Version -eq $state.LastProbeVersion) {
            $state.LastResult = 'Waiting for the next backup.'
            return
        }

        if ((Get-BackupWindow (Get-Date)).IsOpen) { return }
        if (!(Get-Command Use-DruvaMenu -ErrorAction SilentlyContinue)) {
            . (Join-Path $PSScriptRoot 'DruvaTray.ps1')
        }
        if (!(Use-DruvaMenu 'Pause Backup' -Invoke)) {
            $state.LastProbeVersion = $status.Version
            $state.LastResult = 'Waiting for a pausable backup.'
            return
        }
        $pausedAt = Get-Date
        Start-Sleep -Milliseconds 650
        if (!(Use-DruvaMenu 'Resume Backup')) { throw 'Druva has not confirmed the pause in its tray menu.' }
        Record-Pause $state $pausedAt
        $state.NextCheckAt = (Get-PausedCheckTime $pausedAt $window).ToString('o')
        $state.LastProbeVersion = $null
        $state.LastResult = 'Paused backup.'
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
