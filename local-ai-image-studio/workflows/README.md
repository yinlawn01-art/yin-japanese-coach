# Workflows

These JSON files are ComfyUI's **API format** (node id → `class_type` + `inputs`), not the canvas UI format. The backend loads one, deletes the `_studio` block, patches prompts and sizes, and POSTs the rest to `{comfyui}/prompt`.

`_studio` is never sent. It names the nodes the backend edits and records why the graph is shaped for an 8 GB GPU.

| File | When it runs |
| --- | --- |
| `sdxl_text2img.json` | SDXL text-to-image. Default path. |
| `sdxl_img2img.json` | SDXL image-to-image. Needs an upload. |
| `sdxl_upscale.json` | Upscale hook. Uses the model's own scale. |
| `flux_schnell_text2img.json` | Optional FLUX.1 Schnell text-to-image. |

LoRA and ControlNet are not separate files. When the request names one, the backend inserts `LoraLoader` or `ControlNetLoader` + `ControlNetApplyAdvanced` into the SDXL graph before posting it. Weight files stay in ComfyUI's `models/loras` and `models/controlnet` folders.

Launch ComfyUI with `--lowvram --fp16-vae` on an RTX 3050 8 GB. The tiled VAE in these graphs is the other half of that limit: tile size 512, so a 1024 image is not decoded in one pass.
