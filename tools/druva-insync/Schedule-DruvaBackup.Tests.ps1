$file = Join-Path $PSScriptRoot 'Schedule-DruvaBackup.ps1'
$tokens = $null
$errors = $null
$syntax = [System.Management.Automation.Language.Parser]::ParseFile($file, [ref] $tokens, [ref] $errors)
if ($errors) { throw ($errors | Out-String) }
foreach ($name in 'Get-BackupWindow', 'Get-NextDruvaCheck', 'Get-PausedCheckTime', 'Read-DruvaBackupStatus',
    'Read-ScheduleState', 'Record-Pause', 'Invoke-DruvaPause', 'Run-BackupSchedule') {
    $function = $syntax.Find({ param($node)
        $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name
    }, $false)
    . ([scriptblock]::Create($function.Extent.Text))
}

$backupIntervalHours = 2
$nativePauseHours = 12

Describe 'Scheduled backup launcher' {
    It 'runs PowerShell without a visible console and returns the script exit code' {
        $folder = New-Item -ItemType Directory -Path (Join-Path $TestDrive 'Druva fixture')
        $launcher = Join-Path $folder.FullName 'Run-DruvaBackupHidden.js'
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Run-DruvaBackupHidden.js') -Destination $launcher
        @'
param([string] $Action)
Add-Type -Name ConsoleWindow -Namespace DruvaFixture -MemberDefinition @"
[DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
"@
$visible = [DruvaFixture.ConsoleWindow]::IsWindowVisible([DruvaFixture.ConsoleWindow]::GetConsoleWindow())
Set-Content -LiteralPath (Join-Path $PSScriptRoot 'result.txt') -Value "$Action $visible"
exit 23
'@ | Set-Content -LiteralPath (Join-Path $folder.FullName 'Schedule-DruvaBackup.ps1')

        $hostPath = Join-Path ([Environment]::SystemDirectory) 'wscript.exe'
        $result = Start-Process -FilePath $hostPath -ArgumentList ('//B //NoLogo "{0}"' -f $launcher) `
            -WindowStyle Hidden -Wait -PassThru

        $result.ExitCode | Should Be 23
        Get-Content -LiteralPath (Join-Path $folder.FullName 'result.txt') | Should Be 'Run False'
    }
}

Describe 'Recurring backup window' {
    It 'opens at 1 AM and closes at 7 AM' {
        (Get-BackupWindow ([datetime] '2026-12-03T00:59:59')).IsOpen | Should Be $false
        (Get-BackupWindow ([datetime] '2026-12-03T01:00:00')).IsOpen | Should Be $true
        (Get-BackupWindow ([datetime] '2026-12-03T06:59:59')).IsOpen | Should Be $true
        (Get-BackupWindow ([datetime] '2026-12-03T07:00:00')).IsOpen | Should Be $false
    }

    It 'checks again after a morning pause expires before 1 AM' {
        $pause = [datetime] '2026-12-02T07:03:00'
        (Get-PausedCheckTime $pause (Get-BackupWindow $pause)) | Should Be ([datetime] '2026-12-02T19:03:02')
    }

    It 'waits until the morning check when a pause expires overnight' {
        $pause = [datetime] '2026-12-02T15:00:14'
        (Get-PausedCheckTime $pause (Get-BackupWindow $pause)) | Should Be ([datetime] '2026-12-03T07:00:00')
    }

    It 'checks near the expected backup after an observed completion' {
        $now = [datetime] '2026-12-02T08:10:00'
        $status = [pscustomobject]@{ Status = 'Idle'; ObservedAt = [datetime] '2026-12-02T07:30:00' }
        (Get-NextDruvaCheck $now (Get-BackupWindow $now) $status) | Should Be ([datetime] '2026-12-02T09:30:00')
    }

    It 'waits two hours when a backup start time is unknown' {
        $now = [datetime] '2026-12-02T16:11:00'
        (Get-NextDruvaCheck $now (Get-BackupWindow $now) $null) | Should Be ([datetime] '2026-12-02T18:11:00')
    }

    It 'skips to morning when a two-hour check would land overnight' {
        $now = [datetime] '2026-12-02T23:45:00'
        (Get-NextDruvaCheck $now (Get-BackupWindow $now) $null) | Should Be ([datetime] '2026-12-03T07:00:00')
    }

    It 'schedules the morning check if retrying reaches the overnight window' {
        $now = [datetime] '2026-12-03T01:00:01'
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

    It 'recognizes when Druva resumes a paused backup as its timer expires' {
        $status = Read-DruvaBackupStatus @'
[2026-12-03 09:38:03,367] [INFO] inSync is paused.
[2026-12-03 21:38:03,380] [INFO] resuming backup as pause interval expired
'@
        $status.Status | Should Be 'Active'
        $status.ObservedAt | Should Be ([datetime] '2026-12-03T21:38:03')
    }
}

Describe 'Druva tray retries' {
    It 'tries immediately, retries a failed tray lookup, and accepts the log confirmation' {
        $script:attempts = 0
        $script:delays = @()
        $script:confirmedAt = [datetime] '2026-12-02T10:00:01'
        function Get-Date { [datetime] '2026-12-02T10:00:00' }
        function Start-Sleep([int] $Seconds, [int] $Milliseconds) {
            $script:delays += $(if ($Seconds) { $Seconds * 1000 } else { $Milliseconds })
        }
        function Get-BackupLogState {
            if ($script:attempts -eq 2) {
                return [pscustomobject]@{ Status = 'Paused'; PausedAt = $script:confirmedAt }
            }
            [pscustomobject]@{ Status = 'Active' }
        }
        function Use-DruvaMenu($Label, [switch] $Invoke, $ReadOnlyLabel) {
            if ($Label -ne 'Pause Backup' -or !$Invoke) { throw 'Unexpected tray action.' }
            $script:attempts++
            if ($script:attempts -eq 1) { throw 'Could not find the Druva tray menu.' }
            $true
        }

        $pause = Invoke-DruvaPause
        $pause.PausedAt | Should Be $script:confirmedAt
        $pause.AlreadyPaused | Should Be $false
        $script:attempts | Should Be 2
        ($script:delays -join ',') | Should Be '1000,350'
    }

    It 'recognizes an existing pause from the first tray menu when the log is unavailable' {
        $script:attempts = 0
        function Get-Date { [datetime] '2026-12-02T10:00:00' }
        function Get-BackupLogState { [pscustomobject]@{ Status = 'Unknown' } }
        function Start-Sleep { throw 'Unexpected retry.' }
        function Use-DruvaMenu($Label, [switch] $Invoke, $ReadOnlyLabel) {
            $script:attempts++
            if ($Label -eq 'Pause Backup' -and $Invoke -and $ReadOnlyLabel -eq 'Resume Backup') {
                [pscustomobject]@{ Label = 'Resume Backup' }
            }
        }

        $pause = Invoke-DruvaPause
        $pause.AlreadyPaused | Should Be $true
        $pause.PausedAt | Should BeNullOrEmpty
        $script:attempts | Should Be 1
    }

    It 'waits for a delayed log update after sending one pause command' {
        $script:pauseCount = 0
        $script:clock = [datetime] '2026-12-02T10:00:00'
        $script:confirmedAt = $script:clock.AddSeconds(3)
        function Get-Date { $script:clock }
        function Start-Sleep([int] $Seconds, [int] $Milliseconds) {
            $script:clock = $script:clock.AddSeconds($Seconds).AddMilliseconds($Milliseconds)
        }
        function Get-BackupLogState {
            if ($script:clock -ge $script:confirmedAt) {
                return [pscustomobject]@{ Status = 'Paused'; PausedAt = $script:confirmedAt }
            }
            [pscustomobject]@{ Status = 'Active' }
        }
        function Use-DruvaMenu($Label, [switch] $Invoke, $ReadOnlyLabel) {
            if ($Label -eq 'Pause Backup' -and $Invoke) {
                $script:pauseCount++
                return [pscustomobject]@{ Label = 'Pause Backup' }
            }
        }

        $pause = Invoke-DruvaPause
        $pause.PausedAt | Should Be $script:confirmedAt
        $pause.AlreadyPaused | Should Be $false
        $script:pauseCount | Should Be 1
    }

    It 'leaves the backup running if the overnight window opens while the tray is unavailable' {
        $script:attempts = 0
        $script:clock = [datetime] '2026-12-03T00:59:59'
        function Get-Date { $script:clock }
        function Get-BackupLogState { [pscustomobject]@{ Status = 'Active' } }
        function Start-Sleep([int] $Seconds) { $script:clock = $script:clock.AddSeconds($Seconds) }
        function Use-DruvaMenu($Label, [switch] $Invoke, $ReadOnlyLabel) {
            $script:attempts++
            throw 'The Windows system tray is unavailable.'
        }

        (Invoke-DruvaPause) | Should BeNullOrEmpty
        $script:attempts | Should Be 1
    }
}

Describe 'Scheduled pause cycle' {
    It 'pauses active backups twice and lets the client timer expire overnight' {
        $stateFile = Join-Path $TestDrive 'state.json'
        $script:testState = Read-ScheduleState
        $script:clock = [datetime] '2026-12-02T07:03:00'
        $script:logStatus = 'Active'
        $script:pauseCount = 0
        $script:trayChecks = 0

        function Get-Date { return $script:clock }
        function Get-BackupLogState { return [pscustomobject]@{ Status = $script:logStatus; Version = 'fixture' } }
        function Read-ScheduleState { return $script:testState }
        function Save-ScheduleState($State) { $script:testState = $State }
        function Set-BackupCheckTrigger($Time) { $script:scheduledCheck = $Time }
        function Use-DruvaMenu($Label, [switch] $Invoke, $ReadOnlyLabel) {
            $script:trayChecks++
            if ($Invoke) {
                if ($Label -ne 'Pause Backup') { throw "Unexpected tray action $Label" }
                $script:pauseCount++
            }
            return [pscustomobject]@{ Label = $Label }
        }

        Run-BackupSchedule
        $script:pauseCount | Should Be 1
        ([datetime] $script:testState.LastPausedAt) | Should Be $script:clock
        ([datetime] $script:testState.NextCheckAt) | Should Be ([datetime] '2026-12-02T19:03:02')
        $script:scheduledCheck | Should Be ([datetime] '2026-12-02T19:03:02')

        $script:clock = [datetime] '2026-12-02T10:00:00'
        $script:logStatus = 'Paused'
        $checksAfterPause = $script:trayChecks
        Run-BackupSchedule
        $script:pauseCount | Should Be 1

        $script:clock = [datetime] '2026-12-02T19:05:00'
        Run-BackupSchedule
        $script:trayChecks | Should Be $checksAfterPause
        $script:testState.LastResult | Should Be 'Waiting for the current pause to expire.'
        ([datetime] $script:testState.LastPausedAt) | Should Be ([datetime] '2026-12-02T07:03:00')
        $script:scheduledCheck | Should Be ([datetime] '2026-12-02T21:05:00')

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
