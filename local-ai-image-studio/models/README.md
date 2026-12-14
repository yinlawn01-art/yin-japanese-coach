# Models

This folder is a reminder, not a model zoo. Do not commit weights here. Multi-gigabyte checkpoints belong in **ComfyUI's** model folders. The app only stores the file names in Settings and asks ComfyUI to load them.

Nothing in this repository calls a cloud image API. If a file is not on disk, generation fails locally.

## Stable Diffusion XL (default)

| File | Approx. size | Put it in |
| --- | --- | --- |
| `sd_xl_base_1.0.safetensors` | 6.9 GB | `ComfyUI/models/checkpoints/` |

Download the fp16 base checkpoint from [stabilityai/stable-diffusion-xl-base-1.0](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0). License: CreativeML Open RAIL++-M. Read it before you use the weights.

The checkpoint includes a VAE. A separate VAE is optional. If you see bad colors, the usual fix is `sdxl_vae.safetensors` (the fp16-fix VAE) in `ComfyUI/models/vae/`.

On an 8 GB RTX 3050 this file plus the VAE does not fit resident. Start ComfyUI with:

```text
python main.py --lowvram --fp16-vae
```

## FLUX.1 Schnell (optional)

Schnell is Apache-2.0. The full bf16 UNet is about 23 GB and is the wrong file for this GPU. Use the fp8 UNet and the fp8 T5 encoder.

| File | Approx. size | Put it in |
| --- | --- | --- |
| `flux1-schnell-fp8.safetensors` | 12 GB | `ComfyUI/models/unet/` |
| `clip_l.safetensors` | 250 MB | `ComfyUI/models/clip/` |
| `t5xxl_fp8_e4m3fn.safetensors` | 4.9 GB | `ComfyUI/models/clip/` |
| `ae.safetensors` | 340 MB | `ComfyUI/models/vae/` |

Common sources (download them yourself):

- fp8 UNet: [Comfy-Org/flux1-schnell](https://huggingface.co/Comfy-Org/flux1-schnell)
- `clip_l` and `t5xxl_fp8_e4m3fn`: [comfyanonymous/flux_text_encoders](https://huggingface.co/comfyanonymous/flux_text_encoders)
- `ae.safetensors`: [black-forest-labs/FLUX.1-schnell](https://huggingface.co/black-forest-labs/FLUX.1-schnell)

Even with fp8 and `--lowvram`, FLUX on 8 GB is tight. The app defaults that model to 768 square and one image. If it still runs out of memory, stay on SDXL.

`UNETLoader` reads `models/unet/` (sometimes shown as `diffusion_models`). It does not read `models/checkpoints/`.

## LoRA, ControlNet, upscale

These are workflow hooks. The app passes the file name through. You pick the file and its license.

| Kind | Example file name | ComfyUI folder |
| --- | --- | --- |
| SDXL LoRA | `your-lora.safetensors` | `models/loras/` |
| SDXL ControlNet | `controlnet-canny-sdxl.safetensors` | `models/controlnet/` |
| Upscale model | `4x-UltraSharp.pth` | `models/upscale_models/` |

ControlNet expects a ComfyUI-compatible SDXL control model, not a random `.bin` from another runtime. The upscale graph uses the model's native scale. A 4× model on a 768 input emits about 3072 pixels on the long edge, which is why the API caps upscale inputs.

## Disk space

SDXL alone needs about 7 GB free. The optional FLUX fp8 stack needs about 18 GB more. Keep those files out of this git repository. The app's `.gitignore` rejects `*.safetensors`, `*.ckpt`, `*.pt`, `*.pth`, `*.bin`, and `*.gguf`.
