# Local AI Image Studio

A Windows desktop app that generates images on your PC with your NVIDIA GPU. The Electron shell opens a React UI and a local FastAPI process. That process talks only to [ComfyUI](https://github.com/comfyanonymous/ComfyUI) on your machine. There is no cloud image API and no paid generation service.

The default model is Stable Diffusion XL. FLUX.1 Schnell is optional. LoRA, ControlNet, and upscaling are workflow hooks: you download those files yourself, and the app passes the file name to ComfyUI.

The target machine is an NVIDIA GeForce RTX 3050 8 GB on Windows 11. Defaults assume that card: one image at a time, fp16, a tiled VAE, and ComfyUI launched with `--lowvram --fp16-vae`.

This folder lives next to the Flutter app in the same repository. Run everything below from `local-ai-image-studio/`.

## Requirements

- Windows 11, or another OS for development
- NVIDIA driver new enough that `nvidia-smi` works
- Python 3.11+
- Node.js 20+
- ComfyUI, installed separately
- The SDXL base checkpoint, downloaded separately (about 6.9 GB)

CUDA is used by ComfyUI’s PyTorch build, not by this UI. This repository does not vendor model weights.

## Install ComfyUI and the models

Follow [docs/installation.md](docs/installation.md). Short version:

1. Install ComfyUI (the Windows portable build is the usual choice).
2. Put `sd_xl_base_1.0.safetensors` in `ComfyUI/models/checkpoints/`.
3. Start ComfyUI from its folder:

```text
python main.py --listen 127.0.0.1 --port 8188 --lowvram --fp16-vae
```

4. Leave that window open. In the app, Settings should say `http://127.0.0.1:8188`.

File names, folders, and the optional FLUX stack are listed in [models/README.md](models/README.md). Do not commit the weights.

If ComfyUI is not running, Generate returns a clear error and the UI explains how to point Settings at a local server. It will not fall back to a cloud model.

## Run in development

From this folder:

```bash
python3 -m pip install -r backend/requirements.txt -r backend/requirements-dev.txt
npm install
npm --prefix frontend install
npm run dev
```

On Windows, `scripts/windows-setup.ps1` creates a Python environment under `%LOCALAPPDATA%\LocalAIImageStudio\venv`, which both the dev script and the packaged app look for. You can also use a venv at `backend/.venv`.

`npm run dev` starts three processes: the API on `http://127.0.0.1:8765`, the Vite UI on `http://127.0.0.1:5173`, and Electron. The API binds to loopback.

Dry-run is off by default. Turn it on in Settings only when you want labeled placeholder images and no ComfyUI call. The pictures say `DRY RUN — not a model image`.

To run the UI in a browser without Electron, start the API and Vite, then open `http://127.0.0.1:5173`.

```bash
node scripts/dev-backend.cjs
npm --prefix frontend run dev
```

## Tests

```bash
cd backend
python3 -m pip install -r requirements.txt -r requirements-dev.txt
python3 -m pytest
```

From this folder, `npm test` runs the same suite. The tests cover the 8 GB caps, the ComfyUI-offline error, dry-run generate, gallery export, and workflow patching. They do not need a GPU.

## Package a Windows .exe

On a Windows machine, from this folder:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\windows-setup.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\package-win.ps1
```

`package-win.ps1` installs Node dependencies, builds the UI, and runs `electron-builder --win nsis`. The installer is written to `release/Local-AI-Image-Studio-Setup-0.1.0.exe`.

The installer contains the Electron shell, the built UI, the Python API source, the workflow JSON, and the database schema. It does **not** contain Python, ComfyUI, or model weights. On a new PC, install Python, run `windows-setup.ps1`, install ComfyUI, download the checkpoint, then launch the app. Details are in [docs/setup.md](docs/setup.md).

The installer is `Local-AI-Image-Studio-Setup-0.1.0.exe`. It is unsigned. Windows SmartScreen may block the first launch until you choose More info, then Run anyway.

## Layout

| Path | What it is |
| --- | --- |
| `electron/` | Desktop shell |
| `frontend/` | React + Tailwind UI |
| `backend/` | FastAPI, SQLite, ComfyUI client, GPU queue |
| `database/schema.sql` | SQLite schema |
| `workflows/` | ComfyUI API-format graphs |
| `config/settings.example.json` | Optional settings file |
| `models/README.md` | What to download, and where it goes |
| `outputs/` | Generated images in dev (not committed) |
| `docs/api.md` | HTTP API |
| `docs/installation.md` | ComfyUI, drivers, models |
| `docs/setup.md` | Dev setup and Windows packaging |

## What is not included

- ComfyUI itself
- SDXL, FLUX, LoRA, ControlNet, or upscale weights
- A CUDA toolkit install inside this repo (use the PyTorch build ComfyUI documents)
- A Windows `.exe` built on this Linux checkout
