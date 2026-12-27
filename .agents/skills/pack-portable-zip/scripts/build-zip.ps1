$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..\..")).Path
Set-Location $root

$zipPath = Join-Path $root "KardanGlasSimulator3d_Portable.zip"
$stageDir = Join-Path $env:TEMP "KardanGlasSimulator3d_Stage"

if (Test-Path $stageDir) { Remove-Item -Recurse -Force $stageDir }
if (Test-Path $zipPath) { Remove-Item -Force $zipPath }

New-Item -ItemType Directory -Force -Path $stageDir | Out-Null

$itemsToCopy = @(
  "index.html",
  "README.md",
  "AGENTS.md",
  "css",
  "js",
  "vendor",
  "assets",
  ".agents"
)

foreach ($item in $itemsToCopy) {
  $src = Join-Path $root $item
  if (Test-Path $src) {
    Copy-Item -Path $src -Destination (Join-Path $stageDir $item) -Recurse -Force
  }
}

$entries = Get-ChildItem -Force -Path $stageDir | Select-Object -ExpandProperty FullName
Compress-Archive -Path $entries -DestinationPath $zipPath -Force
Remove-Item -Recurse -Force $stageDir

$info = Get-Item -Force $zipPath
Write-Host ("ZIP erfolgreich erstellt: {0} ({1:N1} KB)" -f $info.FullName, ($info.Length / 1KB))
