$file = Join-Path $PSScriptRoot 'Schedule-DruvaBackup.ps1'
$tokens = $null
$errors = $null
$syntax = [System.Management.Automation.Language.Parser]::ParseFile($file, [ref] $tokens, [ref] $errors)
if ($errors) { throw ($errors | Out-String) }
foreach ($name in 'Get-BackupWindow', 'Get-NextDruvaCheck', 'Get-PausedCheckTime', 'Read-DruvaBackupStatus',
    'Read-ScheduleState', 'Record-Pause', 'Run-BackupSchedule') {
    $function = $syntax.Find({ param($node)
        $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name
    }, $false)
    . ([scriptblock]::Create($function.Extent.Text))
}

$backupIntervalHours = 2
$nativePauseHours = 12

Describe 'Recurring backup window' {
    It 'opens at 1 AM and closes at 7 AM' {
        (Get-BackupWindow ([datetime] '2026-12-03T00:59:59')).IsOpen | Should Be $false
        (Get-BackupWindow ([datetime] '2026-12-03T01:00:00')).IsOpen | Should Be $true
        (Get-BackupWindow ([datetime] '2026-12-03T06:59:59')).IsOpen | Should Be $true
        (Get-BackupWindow ([datetime] '2026-12-03T07:00:00')).IsOpen | Should Be $false
    }

    It 'checks again after a morning pause expires before 1 AM' {
        $pause = [datetime] '2026-12-02T07:03:00'
        (Get-PausedCheckTime $pause (Get-BackupWindow $pause)) | Should Be ([datetime] '2026-12-02T19:04:00')
    }

    It 'waits until the morning check when a pause expires overnight' {
        $pause = [datetime] '2026-12-02T15:00:14'
        (Get-PausedCheckTime $pause (Get-BackupWindow $pause)) | Should Be ([datetime] '2026-12-03T07:00:00')
    }

    It 'checks near the expected backup after an observed completion' {
        $now = [datetime] '2026-12-02T08:10:00'
        $status = [pscustomobject]@{ Status = 'Idle'; ObservedAt = [datetime] '2026-12-02T07:30:00' }
        (Get-NextDruvaCheck $now (Get-BackupWindow $now) $status) | Should Be ([datetime] '2026-12-02T09:32:00')
    }

    It 'waits two hours when a backup start time is unknown' {
        $now = [datetime] '2026-12-02T16:11:00'
        (Get-NextDruvaCheck $now (Get-BackupWindow $now) $null) | Should Be ([datetime] '2026-12-02T18:11:00')
    }

    It 'skips to morning when a two-hour check would land overnight' {
        $now = [datetime] '2026-12-02T23:45:00'
        (Get-NextDruvaCheck $now (Get-BackupWindow $now) $null) | Should Be ([datetime] '2026-12-03T07:00:00')
    }
}

Describe 'Druva log status' {
    It 'keeps the confirmed pause time when a scheduled start is blocked' {
        $status = Read-DruvaBackupStatus @'
[2026-12-02 14:59:25,879] [INFO] Backup is already running.
[2026-12-02 15:00:14,259] [INFO] inSync is paused.
[2026-12-02 15:00:52,045] [WARNING] Failed to start scheduled backup. client is paused.
'@
        $status.Status | Should Be 'Paused'
        $status.PausedAt | Should Be ([datetime] '2026-12-02T15:00:14')
    }

    It 'identifies the next running backup after a pause' {
        $status = Read-DruvaBackupStatus @'
[2026-12-02 07:00:00,101] [INFO] inSync is paused.
[2026-12-02 19:01:00,100] [INFO] Sync started at Wed Dec  2 19:01:00 2026
'@
        $status.Status | Should Be 'Active'
    }

    It 'identifies a completed backup as idle' {
        $status = Read-DruvaBackupStatus @'
[2026-12-02 05:30:28,303] [INFO] Sync started at Wed Dec  2 05:30:28 2026
[2026-12-02 06:12:17,397] [INFO] Finished backup cycle.
'@
        $status.Status | Should Be 'Idle'
    }
}

Describe 'Scheduled pause cycle' {
    It 'pauses active backups twice and lets the client timer expire overnight' {
        $stateFile = Join-Path $TestDrive 'state.json'
        $script:testState = Read-ScheduleState
        $script:clock = [datetime] '2026-12-02T07:03:00'
        $script:logStatus = 'Active'
        $script:pauseCount = 0

        function Get-Date { return $script:clock }
        function Get-BackupLogState { return [pscustomobject]@{ Status = $script:logStatus; Version = 'fixture' } }
        function Read-ScheduleState { return $script:testState }
        function Save-ScheduleState($State) { $script:testState = $State }
        function Set-BackupCheckTrigger($Time) { $script:scheduledCheck = $Time }
        function Use-DruvaMenu($Label, [switch] $Invoke) {
            if ($Invoke) {
                if ($Label -ne 'Pause Backup') { throw "Unexpected tray action $Label" }
                $script:pauseCount++
            }
            return $true
        }

        Run-BackupSchedule
        $script:pauseCount | Should Be 1
        ([datetime] $script:testState.LastPausedAt) | Should Be $script:clock
        ([datetime] $script:testState.NextCheckAt) | Should Be ([datetime] '2026-12-02T19:04:00')
        $script:scheduledCheck | Should Be ([datetime] '2026-12-02T19:04:00')

        $script:clock = [datetime] '2026-12-02T10:00:00'
        $script:logStatus = 'Paused'
        Run-BackupSchedule
        $script:pauseCount | Should Be 1

        $script:clock = [datetime] '2026-12-02T19:05:00'
        $script:logStatus = 'Active'
        Run-BackupSchedule
        $script:pauseCount | Should Be 2
        ([datetime] $script:testState.LastPausedAt) | Should Be $script:clock
        ([datetime] $script:testState.NextCheckAt) | Should Be ([datetime] '2026-12-03T07:00:00')

        $script:clock = [datetime] '2026-12-03T01:00:00'
        Run-BackupSchedule
        $script:pauseCount | Should Be 2
        ([datetime] $script:testState.NativePauseUntil) | Should Be ([datetime] '2026-12-03T07:05:00')
        ([datetime] $script:testState.NextCheckAt) | Should Be ([datetime] '2026-12-03T07:00:00')
    }
}
