# Setup

How to run Local AI Image Studio from source, how settings work, and how to build the Windows installer. ComfyUI and the checkpoints are covered in [installation.md](installation.md).

## Source checkout

You need Python 3.11+ and Node.js 20+. From `local-ai-image-studio/`:

```bash
python3 -m pip install -r backend/requirements.txt -r backend/requirements-dev.txt
npm install
npm --prefix frontend install
npm run dev
```

`npm run dev` starts:

| Process | Address | Role |
| --- | --- | --- |
| FastAPI (uvicorn) | `http://127.0.0.1:8765` | Jobs, gallery, settings, GPU report |
| Vite | `http://127.0.0.1:5173` | React UI in development |
| Electron | desktop window | Loads the Vite URL |

Electron does not start a second API during `npm run dev`. The backend script does. If you launch Electron by itself (`npm start`), it builds the UI and starts uvicorn itself.

Python is resolved in this order:

1. `backend/.venv`
2. `%LOCALAPPDATA%\LocalAIImageStudio\venv` on Windows
3. `~/.local-ai-image-studio/venv`
4. `py -3` on Windows, otherwise `python3`

### Windows, first time

```powershell
cd local-ai-image-studio
powershell -ExecutionPolicy Bypass -File .\scripts\windows-setup.ps1
npm install
npm --prefix frontend install
npm run dev
```

`windows-setup.ps1` only creates the Python venv and installs `backend/requirements.txt`. It does not download ComfyUI or weights.

### Browser only

```bash
node scripts/dev-backend.cjs
npm --prefix frontend run dev
```

Open `http://127.0.0.1:5173`. The page calls `http://127.0.0.1:8765`.

## First real image

1. ComfyUI is running with `--lowvram --fp16-vae`.
2. Settings → ComfyUI URL is `http://127.0.0.1:8188`. Dry-run is off.
3. The header shows the GPU name from `nvidia-smi`, a VRAM bar, and the Low-VRAM badge.
4. Prompt, Generate. One job runs at a time. Extra clicks wait in the queue.
5. The gallery stores the PNG. Export PNG or JPG from the image.

If the header says no NVIDIA GPU, `nvidia-smi` is missing or failed. Generation can still be attempted; ComfyUI will be the thing that fails if CUDA is absent.

## Settings

The Settings page writes SQLite (`data/studio.db` in dev, the Electron `userData` folder when packaged).

Optional file: copy `config/settings.example.json` to `config/settings.json`. Values there fill any key the database does not already have. After you click Save in the UI, the database wins.

| Key | Default | Meaning |
| --- | --- | --- |
| `comfyui_url` | `http://127.0.0.1:8188` | Local ComfyUI. Cloud image hosts are rejected. |
| `dry_run` | `false` | Placeholders only. Labeled in the UI and on the image. |
| `low_vram` | `true` | Tiled VAE at tile 512, and the 8 GB batch caps. |
| `allow_resolution_override` | `false` | Lets a request pass the 1024 / 768 pixel caps. Long edge still stops at 1536. |
| `checkpoint_sdxl` | `sd_xl_base_1.0.safetensors` | File name inside ComfyUI’s checkpoints folder. |
| `checkpoint_flux` | `flux1-schnell-fp8.safetensors` | File name inside ComfyUI’s `unet` folder. |
| `comfy_launch_flags` | `--lowvram --fp16-vae` | Reminder text. The app does not launch ComfyUI. |
| `update_check_url` | empty | Optional JSON URL with a `version` field. |
| `github_repo` | empty | Optional `owner/name`. Used only when the URL is empty. |

Update checks run once when the window opens. No URL and no repo means no network call. A timeout or an offline machine shows “Update check skipped” and the rest of the app keeps working.

## Where files go

| | Dev (`npm run dev`) | Packaged app |
| --- | --- | --- |
| Database | `local-ai-image-studio/data/studio.db` | Electron userData `data/studio.db` |
| Images | `local-ai-image-studio/outputs/` | userData `data/outputs/` |
| Uploads | `outputs/uploads/` | the same outputs folder |

`outputs/` is gitignored except for `.gitkeep`. Do not commit generated images.

## 8 GB behavior

The API changes a request before it queues it, and the UI shows the notes.

- Sizes snap to multiples of 64.
- SDXL is kept at or under 1024×1024 pixels unless the override is on.
- FLUX is kept at or under 768×768, CFG is forced to 1, and steps are capped.
- Batch size at 1024 is 1. At 768 it is 2. At 512 it is 4. Images in a batch still run one after another, with `batch_size: 1` in the latent, so the card never samples a batch in one pass.
- Only one job runs. The next waits.
- Upscale inputs are capped at 768 on the long edge (1024 with the override) because a 4× model multiplies that.
- A long edge past 1536 is refused even with the override.

Low-VRAM off switches the graph from `VAEDecodeTiled` to `VAEDecode`. Leave it on for an RTX 3050.

## Package the Windows installer

Run this on Windows. electron-builder’s NSIS target is configured in `package.json` (`build.win`, `build.nsis`). The installer is unsigned, so Windows SmartScreen may say it protected your PC. Choose More info, then Run anyway.

`signAndEditExecutable` is false so the Windows package can also be produced on Linux when Wine is installed. A Windows build machine does not need that flag.

```powershell
cd local-ai-image-studio
powershell -ExecutionPolicy Bypass -File .\scripts\windows-setup.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\package-win.ps1
```

Or, after `npm install` and `npm --prefix frontend install`:

```powershell
npm run dist:win
```

That command is `vite build` plus `electron-builder --win nsis --x64`. Output:

```text
release/Local-AI-Image-Studio-Setup-0.1.0.exe
```

The installer is per-user, not one-click, and lets you pick a directory. It creates desktop and Start menu shortcuts.

### What the installer contains

- Electron
- The built React UI
- `backend/` (the FastAPI source, without tests or a venv)
- `workflows/`, `database/schema.sql`, `config/`

### What it does not contain

- Python. The exe looks for `%LOCALAPPDATA%\LocalAIImageStudio\venv\Scripts\python.exe`, then `py -3`.
- ComfyUI.
- Model weights.

On the PC that will run the installed app:

1. Install the NVIDIA driver and confirm `nvidia-smi`.
2. Install Python 3.11+ with the `py` launcher.
3. Run `scripts\windows-setup.ps1` from a checkout, **or** copy `backend\requirements.txt` and create that same venv path by hand. The installed app does not include the setup script’s checkout path; keep the script or recreate the venv:

```powershell
py -3 -m venv "$env:LOCALAPPDATA\LocalAIImageStudio\venv"
& "$env:LOCALAPPDATA\LocalAIImageStudio\venv\Scripts\python.exe" -m pip install -r backend\requirements.txt
```

4. Install ComfyUI and the SDXL checkpoint as in [installation.md](installation.md).
5. Launch **Local AI Image Studio**. The window opens when the API answers `/health`. If Python is missing, a dialog says so.

Generated images for the packaged app are under Electron’s userData directory (`%APPDATA%\local-ai-image-studio` on Windows), not under Program Files.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| “ComfyUI is not reachable” | ComfyUI is running, the port matches Settings, and the URL is not a cloud host. |
| Dialog: local API did not start | Run `windows-setup.ps1`. `py -3 -m uvicorn` must work. Port 8765 must be free. |
| GPU line is empty | `nvidia-smi` is not on PATH. The driver is missing or the process cannot see it. |
| ComfyUI runs out of memory | Stay at 768, keep Low-VRAM on, use `--lowvram` or `--novram`, and do not load FLUX and SDXL together. |
| Workflow node error | The checkpoint file name in Settings does not match the file in ComfyUI’s folder, or the ComfyUI build is older than the graph. |
| Update line says skipped | Expected when offline, or when no update URL is set. Generation does not depend on it. |
| Dry-run images | Settings → Dry-run is on. Turn it off for real sampling. |
