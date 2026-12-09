# Assemble a ready-to-run DeskFlow release for a Windows target.
#
# Usage: scripts/package-release.ps1 -Version <version> -Target <target> -Binary <binary> -OutputDir <dir>
#
# The output directory receives:
#   deskflow-<version>-<target>.zip
#   deskflow-<version>-<target>.zip.sha256
param(
    [Parameter(Mandatory = $true)][string]$Version,
    [Parameter(Mandatory = $true)][string]$Target,
    [Parameter(Mandatory = $true)][string]$Binary,
    [Parameter(Mandatory = $true)][string]$OutputDir
)

$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
$Name = "deskflow-$Version-$Target"

if (-not [System.IO.Path]::IsPathRooted($Binary)) {
    $Binary = Join-Path $Root $Binary
}
if (-not (Test-Path -LiteralPath $Binary -PathType Leaf)) {
    throw "Binary not found at $Binary"
}
if (-not (Test-Path -LiteralPath (Join-Path $Root 'public/build/manifest.json') -PathType Leaf)) {
    throw "$Root/public/build/manifest.json is missing; run 'npm run build' first"
}
if (-not (Test-Path -LiteralPath (Join-Path $Root 'resources/views') -PathType Container)) {
    throw "$Root/resources/views is missing"
}

$Stage = Join-Path ([System.IO.Path]::GetTempPath()) "$Name-$([guid]::NewGuid().ToString('N'))"
$Package = Join-Path $Stage $Name

try {
    New-Item -ItemType Directory -Path $Package -Force | Out-Null

    Copy-Item -LiteralPath $Binary -Destination (Join-Path $Package 'deskflow.exe') -Force

    # public/build holds the compiled frontend; public/storage is a deploy-time link and
    # public/hot is the Vite dev-server marker, neither belongs in a release.
    Copy-Item -LiteralPath (Join-Path $Root 'public') -Destination (Join-Path $Package 'public') -Recurse -Force
    Remove-Item -LiteralPath (Join-Path $Package 'public/hot') -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath (Join-Path $Package 'public/storage') -Recurse -Force -ErrorAction SilentlyContinue

    New-Item -ItemType Directory -Path (Join-Path $Package 'resources') -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $Root 'resources/views') -Destination (Join-Path $Package 'resources/views') -Recurse -Force

    Copy-Item -LiteralPath (Join-Path $Root '.env.example') -Destination $Package -Force
    Copy-Item -LiteralPath (Join-Path $Root 'LICENSE.md') -Destination $Package -Force
    Copy-Item -LiteralPath (Join-Path $Root 'docs/RELEASE.md') -Destination (Join-Path $Package 'README-RELEASE.md') -Force

    foreach ($Directory in @('app', 'app/public', 'framework/cache/data', 'framework/sessions', 'framework/views', 'logs')) {
        $Path = Join-Path $Package "storage/$Directory"
        New-Item -ItemType Directory -Path $Path -Force | Out-Null
        New-Item -ItemType File -Path (Join-Path $Path '.gitkeep') -Force | Out-Null
    }

    @'
@echo off
cd /d "%~dp0"
deskflow.exe start %*
'@ | Set-Content -LiteralPath (Join-Path $Package 'start.bat') -Encoding ascii

    @'
# Start DeskFlow (web app, queue worker and realtime) from this directory.
Set-Location -LiteralPath $PSScriptRoot
& .\deskflow.exe start @args
'@ | Set-Content -LiteralPath (Join-Path $Package 'start.ps1') -Encoding ascii

    New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
    $Archive = Join-Path $OutputDir "$Name.zip"
    Compress-Archive -LiteralPath $Package -DestinationPath $Archive -Force

    $Hash = (Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash.ToLowerInvariant()
    "$Hash  $Name.zip" | Set-Content -LiteralPath "$Archive.sha256" -Encoding ascii

    Write-Host "Packaged $Archive"
}
finally {
    Remove-Item -LiteralPath $Stage -Recurse -Force -ErrorAction SilentlyContinue
}
