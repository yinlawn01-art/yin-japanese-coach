# Build the Windows installer. Run this on Windows. A Linux machine can keep
# the config, but electron-builder will not produce an .exe there without a
# Windows build environment.

$ErrorActionPreference = "Stop"
$StudioRoot = Split-Path -Parent $PSScriptRoot
Set-Location $StudioRoot

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    Write-Error "Node.js 20 or newer is required."
}

npm install
npm --prefix frontend install
npm run dist:win

Write-Host ""
Write-Host "Installer output is in release\."
Write-Host "The installer does not include Python, ComfyUI, or model weights."
Write-Host "On the target PC, run scripts\windows-setup.ps1 once so the app can start the API."
