function Get-SkedPalLoadPath {
  param([string]$ProjectRoot)

  $projectsDirectory = Split-Path -Parent $ProjectRoot
  if ((Split-Path -Leaf $projectsDirectory) -ne "extensions") { return $ProjectRoot }

  $oldPath = Join-Path (Split-Path -Parent $projectsDirectory) (Split-Path -Leaf $ProjectRoot)
  $junction = Get-Item -LiteralPath $oldPath -Force -ErrorAction SilentlyContinue
  if ($junction -and $junction.LinkType -eq "Junction" -and $junction.Target -contains $ProjectRoot) {
    return $oldPath
  }

  return $ProjectRoot
}
