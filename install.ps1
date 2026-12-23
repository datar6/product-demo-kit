# One command on Windows: double-click install.cmd, or run:  powershell -ExecutionPolicy Bypass -File install.ps1
# Checks everything the kit needs, installs what is missing (no admin rights needed), and is safe to rerun.
# Options are passed to setup.mjs: --check (report only), --no-skill, --no-models, --force.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # much faster downloads in Windows PowerShell
Set-Location $PSScriptRoot
$KitHome = Join-Path $env:LOCALAPPDATA 'product-demo-kit'
$CheckOnly = $args -contains '--check'
function Say($s) { Write-Host "`n== $s" }
function Add-UserPath($dir) {
  $p = [Environment]::GetEnvironmentVariable('Path', 'User')
  if (-not (($p -split ';') -contains $dir)) { [Environment]::SetEnvironmentVariable('Path', "$dir;$p", 'User') }
  if (-not (($env:Path -split ';') -contains $dir)) { $env:Path = "$dir;$env:Path" }
}
function Test-Node {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { return $false }
  & node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>20||(a===20&&b>=12)?0:1)"
  return ($LASTEXITCODE -eq 0)
}

if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64') { Write-Host 'Only 64-bit x86 Windows is supported (the voice needs PyTorch for x64).'; exit 1 }

Say 'Node.js (20.12 or newer)'
$nodeDir = Join-Path $KitHome 'node'
if (-not (Test-Node) -and (Test-Path (Join-Path $nodeDir 'node.exe'))) { $env:Path = "$nodeDir;$env:Path" }
if (Test-Node) { Write-Host "found $(node -v)" }
elseif ($CheckOnly) { Write-Host 'MISSING: Node.js 20.12+'; exit 1 }
else {
  $ver = (Invoke-RestMethod https://nodejs.org/dist/index.json | Where-Object { $_.lts } | Select-Object -First 1).version
  Write-Host "installing Node $ver (latest LTS) into $nodeDir"
  New-Item -ItemType Directory -Force $KitHome | Out-Null
  $zip = Join-Path $env:TEMP "node-$ver-win-x64.zip"
  Invoke-WebRequest "https://nodejs.org/dist/$ver/node-$ver-win-x64.zip" -OutFile $zip
  if (Test-Path $nodeDir) { Remove-Item $nodeDir -Recurse -Force }
  Expand-Archive $zip -DestinationPath $KitHome -Force
  Rename-Item (Join-Path $KitHome "node-$ver-win-x64") 'node'
  Remove-Item $zip
  Add-UserPath $nodeDir
  Write-Host "installed $(node -v)"
}

Say 'uv (Python manager)'
$uvDir = Join-Path $env:USERPROFILE '.local\bin'
if (-not (Get-Command uv -ErrorAction SilentlyContinue) -and (Test-Path (Join-Path $uvDir 'uv.exe'))) { $env:Path = "$uvDir;$env:Path" }
if (Get-Command uv -ErrorAction SilentlyContinue) { Write-Host "found $(uv --version)" }
elseif ($CheckOnly) { Write-Host 'MISSING: uv'; exit 1 }
else {
  powershell -NoProfile -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
  Add-UserPath $uvDir
}

& node setup.mjs @args
exit $LASTEXITCODE
