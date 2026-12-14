# Installation

This installs the pieces that have to exist on the PC before Local AI Image Studio can generate a real image. The app itself is installed later, either from source or from the Windows installer. See [setup.md](setup.md) for that step.

Generation stays on the machine. Nothing in this guide creates an account with an image API.

## Hardware and driver

| Piece | What to install |
| --- | --- |
| OS | Windows 11 for the packaged app. Linux is fine for development. |
| GPU | NVIDIA GeForce RTX 3050 8 GB, or another NVIDIA card. The defaults are written for 8 GB. |
| Driver | A current NVIDIA driver. In a terminal, `nvidia-smi` should print the GPU name and memory. |

You do not install the CUDA toolkit for the app. ComfyUI’s own PyTorch build talks to the driver. If `nvidia-smi` fails, fix the driver before you touch Python.

## ComfyUI

1. Download the Windows portable build from the [ComfyUI releases](https://github.com/comfyanonymous/ComfyUI/releases), or clone the repository and follow its README.
2. Use a recent build. The workflows use `VAEDecodeTiled` (including `temporal_size`) and, for the optional FLUX graph, `UNETLoader`, `DualCLIPLoader`, `FluxGuidance`, and `EmptySD3LatentImage`.
3. Start it so it listens on loopback only:

```text
python main.py --listen 127.0.0.1 --port 8188 --lowvram --fp16-vae
```

`--lowvram` streams the model instead of holding every block in VRAM. On an 8 GB card the SDXL checkpoint is already about 6.9 GB, so this flag is required, not optional. `--fp16-vae` keeps the VAE in half precision. If 1024 still runs out of memory, try `--novram` and generate at 768.

Leave this process running while you use the studio. The studio does not launch it for you.

Confirm it is up by opening `http://127.0.0.1:8188` in a browser. The studio’s default URL is that address. Change it in Settings if you picked another port.

## Models

Download these yourself. Do not put them in this git repository. Full table: [../models/README.md](../models/README.md).

### SDXL (required for real images)

| File | Where |
| --- | --- |
| `sd_xl_base_1.0.safetensors` (about 6.9 GB, fp16) | `ComfyUI/models/checkpoints/` |

Source: [stabilityai/stable-diffusion-xl-base-1.0](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0). License: CreativeML Open RAIL++-M. Read it.

The checkpoint includes a VAE. If colors look wrong, add the fp16-fix VAE as `sdxl_vae.safetensors` under `ComfyUI/models/vae/`. The shipped SDXL graph uses the checkpoint VAE.

### FLUX.1 Schnell (optional)

Do not download the 23 GB bf16 UNet. Use the fp8 stack:

| File | Where |
| --- | --- |
| `flux1-schnell-fp8.safetensors` | `ComfyUI/models/unet/` |
| `clip_l.safetensors` | `ComfyUI/models/clip/` |
| `t5xxl_fp8_e4m3fn.safetensors` | `ComfyUI/models/clip/` |
| `ae.safetensors` | `ComfyUI/models/vae/` |

Sources are listed in [../models/README.md](../models/README.md). Schnell is Apache-2.0. On 8 GB this path is optional and can still run out of memory; the app keeps it at 768 square and one image unless you override the resolution cap.

`UNETLoader` reads `models/unet/`, not `models/checkpoints/`.

### Hooks

| Hook | Folder | What the app sends |
| --- | --- | --- |
| LoRA | `ComfyUI/models/loras/` | The file name, SDXL graphs only |
| ControlNet | `ComfyUI/models/controlnet/` | The file name, plus the uploaded image |
| Upscale | `ComfyUI/models/upscale_models/` | The file name, default `4x-UltraSharp.pth` |

You choose the files and you accept their licenses. The upscale graph uses the model’s own scale. A 4× model on a 768 input emits a long edge around 3072, which is why upscale inputs are capped at 768 unless Settings allows an override (and still refused past 1024).

## Disk

Plan on about 7 GB for SDXL. The optional FLUX fp8 stack is about 18 GB more. The studio’s outputs are separate small PNGs.

## What you should see

- `nvidia-smi` prints the GPU.
- `http://127.0.0.1:8188` opens ComfyUI.
- The SDXL file is in `models/checkpoints/` under the exact name in Settings.

Then follow [setup.md](setup.md) to run or package the studio.
