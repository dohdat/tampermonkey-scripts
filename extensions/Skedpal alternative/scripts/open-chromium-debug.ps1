param(
  [string]$ChromePath = $(if ($env:CHROMIUM_DEBUG_PATH) { $env:CHROMIUM_DEBUG_PATH } else { Join-Path $env:LOCALAPPDATA "Chromium\Application\chrome.exe" }),
  [string]$ProfileDir = $(if ($env:CHROME_DEBUG_PROFILE_DIR) { $env:CHROME_DEBUG_PROFILE_DIR } else { Join-Path $env:LOCALAPPDATA "codex-chrome-profile" }),
  [string]$ExtensionRoot = $(if ($env:SKEDPAL_EXTENSION_ROOT) { $env:SKEDPAL_EXTENSION_ROOT } else { "" }),
  [int]$DebugPort = 9222,
  [string]$View = "tasks",
  [switch]$ForceRelaunch
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "extension-paths.ps1")

function Get-NormalizedPath {
  param([string]$Path)

  if (-not $Path) {
    return ""
  }

  return [System.IO.Path]::GetFullPath($Path).TrimEnd("\")
}

function Test-DedicatedDebugProfile {
  param([string]$Path)

  $normalized = Get-NormalizedPath $Path
  $dailyChromeProfile = Get-NormalizedPath (Join-Path $env:LOCALAPPDATA "Google\Chrome\User Data")
  if ($normalized.StartsWith($dailyChromeProfile, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to launch Chromium debug with a daily Chrome profile: $Path"
  }
}

function Get-DebugTargets {
  param([int]$Port)

  try {
    return @(
      Invoke-RestMethod -Uri "http://127.0.0.1:$Port/json/list" -TimeoutSec 3
    )
  } catch {
    return @()
  }
}

function Get-SkedPalExtensionId {
  param([object[]]$Targets)

  foreach ($target in $Targets) {
    if ($target.url -match "^chrome-extension://([a-p]{32})/src/background/background(?:-v[\d.]+)?\.js$") {
      return $Matches[1]
    }
  }

  foreach ($target in $Targets) {
    if ($target.url -match "^chrome-extension://([a-p]{32})/pages/index\.html") {
      return $Matches[1]
    }
  }

  return ""
}

function Test-CleanDebugTargets {
  param([object[]]$Targets)

  $extensionId = Get-SkedPalExtensionId $Targets
  if (-not $extensionId) {
    return $false
  }

  $hasServiceWorker = [bool]($Targets | Where-Object {
      $_.type -eq "service_worker" -and $_.url -match "^chrome-extension://$extensionId/src/background/background(?:-v[\d.]+)?\.js$"
    } | Select-Object -First 1)
  $hasBadTarget = [bool]($Targets | Where-Object {
      $_.url -eq "chrome-error://chromewebdata/" -or $_.url -match "^https?://alternative/out"
    } | Select-Object -First 1)

  return $hasServiceWorker -and -not $hasBadTarget
}

function Stop-DedicatedDebugChromium {
  param(
    [string]$ResolvedChromePath,
    [string]$ResolvedProfileDir
  )

  $processes = Get-CimInstance Win32_Process -Filter "name = 'chrome.exe'" | Where-Object {
    (Get-NormalizedPath $_.ExecutablePath) -ieq $ResolvedChromePath -and
    $_.CommandLine -like "*--user-data-dir*" -and
    $_.CommandLine -like "*$ResolvedProfileDir*"
  }

  foreach ($process in $processes) {
    Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue
  }
}

function Start-ChromiumDebug {
  param(
    [string]$ResolvedChromePath,
    [string]$ResolvedProfileDir,
    [string]$ResolvedExtensionRoot,
    [int]$Port
  )

  $arguments = @(
    "--remote-debugging-address=127.0.0.1",
    "--remote-debugging-port=$Port",
    "--remote-allow-origins=*",
    "--user-data-dir=`"$ResolvedProfileDir`"",
    "--no-first-run",
    "--no-default-browser-check",
    "--load-extension=`"$ResolvedExtensionRoot`"",
    "--disable-extensions-except=`"$ResolvedExtensionRoot`"",
    "chrome://newtab"
  )

  Start-Process -FilePath $ResolvedChromePath -ArgumentList $arguments -WindowStyle Hidden
}

function Open-ExtensionPage {
  param(
    [string]$ExtensionId,
    [string]$ViewName,
    [int]$Port
  )

  if (-not $ExtensionId) {
    return
  }

  $url = "chrome-extension://$ExtensionId/pages/index.html?view=$ViewName"
  $encodedUrl = [System.Uri]::EscapeDataString($url)
  try {
    Invoke-RestMethod -Method Put -Uri "http://127.0.0.1:$Port/json/new?$encodedUrl" -TimeoutSec 5 | Out-Null
  } catch {
    Invoke-RestMethod -Uri "http://127.0.0.1:$Port/json/new?$encodedUrl" -TimeoutSec 5 | Out-Null
  }
}

if (-not (Test-Path -LiteralPath $ChromePath)) {
  throw "Chromium was not found at $ChromePath"
}

$projectRoot = Get-SkedPalLoadPath (Convert-Path -LiteralPath (Join-Path $PSScriptRoot ".."))
if (-not $ExtensionRoot) {
  $ExtensionRoot = Join-Path $projectRoot "out"
}
if (-not (Test-Path -LiteralPath (Join-Path $ExtensionRoot "manifest.json"))) {
  throw "Runtime extension manifest was not found under $ExtensionRoot. Run npm run sync:runtime first."
}

$resolvedChromePath = Get-NormalizedPath $ChromePath
$resolvedProfileDir = Get-NormalizedPath $ProfileDir
$resolvedExtensionRoot = Get-NormalizedPath $ExtensionRoot
Test-DedicatedDebugProfile $resolvedProfileDir
New-Item -ItemType Directory -Force -Path $resolvedProfileDir | Out-Null

$targets = Get-DebugTargets $DebugPort
if (-not $ForceRelaunch -and (Test-CleanDebugTargets $targets)) {
  $extensionId = Get-SkedPalExtensionId $targets
  Open-ExtensionPage -ExtensionId $extensionId -ViewName $View -Port $DebugPort
  Write-Output "Reused Chromium debug session on port $DebugPort for extension $extensionId."
  $targets | ConvertTo-Json -Depth 6
  exit 0
}

Stop-DedicatedDebugChromium -ResolvedChromePath $resolvedChromePath -ResolvedProfileDir $resolvedProfileDir
Start-Sleep -Milliseconds 700
Start-ChromiumDebug -ResolvedChromePath $resolvedChromePath -ResolvedProfileDir $resolvedProfileDir -ResolvedExtensionRoot $resolvedExtensionRoot -Port $DebugPort

$targets = @()
foreach ($attempt in 1..8) {
  Start-Sleep -Milliseconds 700
  $targets = Get-DebugTargets $DebugPort
  if (Test-CleanDebugTargets $targets) {
    break
  }
}

if (-not (Test-CleanDebugTargets $targets)) {
  throw "Chromium debug did not load the SkedPal extension cleanly on port $DebugPort."
}

$extensionId = Get-SkedPalExtensionId $targets
Open-ExtensionPage -ExtensionId $extensionId -ViewName $View -Port $DebugPort
Write-Output "Opened Chromium debug on port $DebugPort for extension $extensionId."
$targets | ConvertTo-Json -Depth 6
