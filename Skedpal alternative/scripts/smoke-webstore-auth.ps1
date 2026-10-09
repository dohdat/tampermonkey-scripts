param(
  [string]$ChromePath = $(if ($env:CHROMIUM_DEBUG_PATH) { $env:CHROMIUM_DEBUG_PATH } else { Join-Path $env:LOCALAPPDATA "Chromium\Application\chrome.exe" }),
  [string]$ProfileDir = $(if ($env:CHROME_DEBUG_PROFILE_DIR) { $env:CHROME_DEBUG_PROFILE_DIR } else { Join-Path $env:LOCALAPPDATA "codex-skedpal-webstore-auth-profile" }),
  [string]$RuntimeDir = $(Join-Path (Split-Path -Parent $PSScriptRoot) "out-review-auth"),
  [int]$DebugPort = 9222,
  [string]$WebStoreExtensionId = "oenjkbhicgdadcjgimdadiopgahcfkii",
  [string]$WebStoreOAuthClientId = "28359381790-spll3bfd5hn20m253ia70u7il7b7pov1.apps.googleusercontent.com",
  [string]$ManifestKey = $(if ($env:SKEDPAL_WEBSTORE_MANIFEST_KEY) { $env:SKEDPAL_WEBSTORE_MANIFEST_KEY } else { "" }),
  [string]$ManifestKeyPath = "",
  [switch]$SkipValidation,
  [switch]$SkipLaunch
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Invoke-Checked {
  param(
    [string]$FilePath,
    [string[]]$Arguments,
    [string]$WorkingDirectory
  )

  $argumentText = ($Arguments | ForEach-Object {
    if ($_ -match "\s") { "`"$_`"" } else { $_ }
  }) -join " "
  Write-Output "> $FilePath $argumentText"

  Push-Location -LiteralPath $WorkingDirectory
  try {
    & $FilePath @Arguments
    if ($LASTEXITCODE -ne 0) {
      throw "$FilePath exited with code $LASTEXITCODE"
    }
  } finally {
    Pop-Location
  }
}

function ConvertTo-ExtensionId {
  param([string]$Key)

  $keyBytes = [Convert]::FromBase64String($Key)
  $sha256 = [System.Security.Cryptography.SHA256]::Create()
  try {
    $hash = $sha256.ComputeHash($keyBytes)
  } finally {
    $sha256.Dispose()
  }

  $id = ""
  for ($index = 0; $index -lt 16; $index++) {
    $byte = $hash[$index]
    $id += [char](97 + (($byte -shr 4) -band 15))
    $id += [char](97 + ($byte -band 15))
  }
  return $id
}

function Normalize-ManifestKey {
  param([string]$Key)

  return ($Key.Trim() `
    -replace "-----BEGIN PUBLIC KEY-----", "" `
    -replace "-----END PUBLIC KEY-----", "" `
    -replace "\s", "")
}

function Get-DebugTargets {
  param([int]$Port)

  try {
    return @(
      Invoke-RestMethod -Uri "http://127.0.0.1:$Port/json/list" -TimeoutSec 5
    )
  } catch {
    return @()
  }
}

function Get-LoadedSkedPalExtensionId {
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

$projectRoot = Split-Path -Parent $PSScriptRoot
$resolvedRuntimeDir = [System.IO.Path]::GetFullPath($RuntimeDir)

if ($ManifestKeyPath) {
  $ManifestKey = (Get-Content -Raw -LiteralPath $ManifestKeyPath).Trim()
}

if (-not $ManifestKey) {
  throw "A Web Store manifest key is required for an auth smoke test. Set SKEDPAL_WEBSTORE_MANIFEST_KEY or pass -ManifestKeyPath so the unpacked test runtime loads as $WebStoreExtensionId."
}

$ManifestKey = Normalize-ManifestKey -Key $ManifestKey
$derivedExtensionId = ConvertTo-ExtensionId -Key $ManifestKey
if ($derivedExtensionId -ne $WebStoreExtensionId) {
  throw "Manifest key derives extension ID $derivedExtensionId, expected $WebStoreExtensionId."
}

if (-not $SkipValidation) {
  Invoke-Checked -FilePath "npm.cmd" -Arguments @("run", "test:coverage") -WorkingDirectory $projectRoot
}

$previousRuntimeDir = $env:SKEDPAL_RUNTIME_DIR
$previousRuntimeOAuthClientId = $env:SKEDPAL_RUNTIME_OAUTH_CLIENT_ID
$previousRuntimeManifestKey = $env:SKEDPAL_RUNTIME_MANIFEST_KEY
$env:SKEDPAL_RUNTIME_DIR = $resolvedRuntimeDir
$env:SKEDPAL_RUNTIME_OAUTH_CLIENT_ID = $WebStoreOAuthClientId
$env:SKEDPAL_RUNTIME_MANIFEST_KEY = $ManifestKey
try {
  Invoke-Checked -FilePath "npm.cmd" -Arguments @("run", "sync:runtime") -WorkingDirectory $projectRoot
} finally {
  if ($null -eq $previousRuntimeDir) { Remove-Item Env:\SKEDPAL_RUNTIME_DIR -ErrorAction SilentlyContinue } else { $env:SKEDPAL_RUNTIME_DIR = $previousRuntimeDir }
  if ($null -eq $previousRuntimeOAuthClientId) { Remove-Item Env:\SKEDPAL_RUNTIME_OAUTH_CLIENT_ID -ErrorAction SilentlyContinue } else { $env:SKEDPAL_RUNTIME_OAUTH_CLIENT_ID = $previousRuntimeOAuthClientId }
  if ($null -eq $previousRuntimeManifestKey) { Remove-Item Env:\SKEDPAL_RUNTIME_MANIFEST_KEY -ErrorAction SilentlyContinue } else { $env:SKEDPAL_RUNTIME_MANIFEST_KEY = $previousRuntimeManifestKey }
}

$runtimeManifestPath = Join-Path $resolvedRuntimeDir "manifest.json"
$runtimeManifest = Get-Content -Raw -LiteralPath $runtimeManifestPath | ConvertFrom-Json
if ($runtimeManifest.oauth2.client_id -ne $WebStoreOAuthClientId) {
  throw "Runtime OAuth client is $($runtimeManifest.oauth2.client_id), expected $WebStoreOAuthClientId."
}
if (-not $runtimeManifest.key) {
  throw "Runtime manifest is missing the Web Store manifest key."
}

if ($SkipLaunch) {
  Write-Output "Prepared Web Store auth smoke runtime at $resolvedRuntimeDir."
  Write-Output "Extension ID: $WebStoreExtensionId"
  Write-Output "OAuth client: $WebStoreOAuthClientId"
  exit 0
}

$previousExtensionRoot = $env:SKEDPAL_EXTENSION_ROOT
$previousDebugProfile = $env:CHROME_DEBUG_PROFILE_DIR
$env:SKEDPAL_EXTENSION_ROOT = $resolvedRuntimeDir
$env:CHROME_DEBUG_PROFILE_DIR = $ProfileDir
try {
  Invoke-Checked -FilePath "powershell" -Arguments @(
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    (Join-Path $PSScriptRoot "open-chromium-debug.ps1"),
    "-ChromePath",
    $ChromePath,
    "-ProfileDir",
    $ProfileDir,
    "-ExtensionRoot",
    $resolvedRuntimeDir,
    "-DebugPort",
    "$DebugPort",
    "-View",
    "settings",
    "-ForceRelaunch"
  ) -WorkingDirectory $projectRoot
} finally {
  if ($null -eq $previousExtensionRoot) { Remove-Item Env:\SKEDPAL_EXTENSION_ROOT -ErrorAction SilentlyContinue } else { $env:SKEDPAL_EXTENSION_ROOT = $previousExtensionRoot }
  if ($null -eq $previousDebugProfile) { Remove-Item Env:\CHROME_DEBUG_PROFILE_DIR -ErrorAction SilentlyContinue } else { $env:CHROME_DEBUG_PROFILE_DIR = $previousDebugProfile }
}

$targets = Get-DebugTargets -Port $DebugPort
$loadedExtensionId = Get-LoadedSkedPalExtensionId -Targets $targets
if ($loadedExtensionId -ne $WebStoreExtensionId) {
  throw "Chromium loaded extension ID $loadedExtensionId, expected $WebStoreExtensionId."
}

Write-Output "Opened Web Store auth smoke test runtime."
Write-Output "Extension ID: $loadedExtensionId"
Write-Output "OAuth client: $WebStoreOAuthClientId"
Write-Output "Next manual check: Settings > Google Calendar > Sign in should complete without Authentication Error."
