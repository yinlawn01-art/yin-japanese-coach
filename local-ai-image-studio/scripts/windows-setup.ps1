# Creates the Python environment the packaged app and local dev look for.
# Run this once on Windows before the first launch. It does not install ComfyUI
# or download model weights.

$ErrorActionPreference = "Stop"
$StudioRoot = Split-Path -Parent $PSScriptRoot
$Requirements = Join-Path $StudioRoot "backend\requirements.txt"

if (-not (Get-Command py -ErrorAction SilentlyContinue)) {
    Write-Error "Python was not found. Install Python 3.11 or newer from python.org and enable the py launcher."
}

$Venv = Join-Path $env:LOCALAPPDATA "LocalAIImageStudio\venv"
Write-Host "Creating $Venv"
py -3 -m venv $Venv
& (Join-Path $Venv "Scripts\python.exe") -m pip install --upgrade pip
& (Join-Path $Venv "Scripts\python.exe") -m pip install -r $Requirements

Write-Host ""
Write-Host "Python environment is ready."
Write-Host "Next: install ComfyUI, download the SDXL checkpoint, and start ComfyUI with --lowvram --fp16-vae."
Write-Host "See docs/installation.md. The app does not bundle ComfyUI or the weights."
