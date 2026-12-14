# HTTP API

Base URL in development and in the desktop app: `http://127.0.0.1:8765`.

The process binds to loopback. Interactive docs are at `/docs`. Errors use FastAPI’s shape:

```json
{ "detail": { "code": "vram_limit", "message": "Human readable reason." } }
```

Validation errors (422) use FastAPI’s default list of fields instead of that object.

There is no route that calls a cloud image model. The only generation backend is ComfyUI at the URL in settings. `POST /generate` returns 503 with code `comfyui_unavailable` when that server does not answer, unless dry-run is on.

## Jobs

A generate call validates the 8 GB caps, then queues the job. One worker runs one job at a time. Poll `GET /status/{job_id}` until `status` is `completed` or `failed`.

`queued` → `running` → `completed` or `failed`.

`progress` is 0–100. `stage` is a short label. `duration_ms` is set when the job finishes. `queue_position` counts jobs ahead of a queued job, including the one that is running.

If the app restarts, leftover `queued` and `running` jobs are marked `failed` with code `interrupted`.

### POST /generate

`202` when the job is queued.

```json
{
  "prompt": "ceramic cup on a wood table",
  "negative_prompt": "blurry, watermark",
  "model": "sdxl",
  "mode": "text2img",
  "width": 768,
  "height": 768,
  "steps": 28,
  "cfg": 6.5,
  "seed": 0,
  "random_seed": true,
  "batch": 1,
  "init_image_id": null,
  "denoise": 0.55,
  "lora_name": null,
  "lora_strength": 0.8,
  "controlnet_name": null,
  "controlnet_strength": 0.7,
  "upscale_model": null,
  "upscale_factor": 2
}
```

| Field | Notes |
| --- | --- |
| `model` | `sdxl` (default) or `flux_schnell` |
| `mode` | `text2img`, `img2img`, `upscale` |
| `width`, `height` | 64–2048. Snapped to multiples of 64. |
| `steps` | 1–80, then capped for the model |
| `cfg` | 0–30. FLUX is forced to 1. |
| `random_seed` | When true, `seed` is ignored. Batch images use seed, seed+1, … |
| `batch` | 1–8, then reduced for the resolution |
| `init_image_id` | Required for img2img, upscale, and ControlNet |
| `lora_name`, `controlnet_name`, `upscale_model` | File names only, no paths. SDXL hooks. |
| `upscale_factor` | Used by dry-run previews. The ComfyUI upscale graph follows the model file’s own scale. |

Response:

```json
{
  "job_id": "uuid",
  "status": "queued",
  "adjusted": {
    "width": 768,
    "height": 768,
    "batch": 1,
    "steps": 28,
    "cfg": 6.5,
    "notes": []
  }
}
```

`notes` explains snaps, downscales, and batch cuts. Image-to-image and upscale measure the uploaded file, not only the numbers in the form, and may resize that file before ComfyUI sees it.

| Status | code | When |
| --- | --- | --- |
| 400 | `vram_limit` | The size is past the hard ceiling, or an upscale input is too large. |
| 400 | `flux_mode` | FLUX with img2img or upscale. |
| 400 | `flux_hook` | FLUX with a LoRA or ControlNet name. |
| 400 | `cloud_api_blocked` | Settings point at a known cloud image host. |
| 422 | `prompt` | Empty prompt on text-to-image or image-to-image. |
| 422 | `init_image` | Img2img, upscale, or ControlNet without an upload. |
| 503 | `comfyui_unavailable` | Dry-run is off and ComfyUI did not answer. |

A job that ComfyUI rejects later becomes `failed` on the status route, with `error_code` `comfyui_error` or `comfyui_unavailable`.

### GET /status/{job_id}

```json
{
  "job_id": "uuid",
  "status": "running",
  "progress": 40,
  "stage": "Image 1 of 1 — ComfyUI",
  "error": null,
  "error_code": null,
  "queue_position": 0,
  "created_at": "2026-01-01T00:00:00+00:00",
  "started_at": "2026-01-01T00:00:01+00:00",
  "finished_at": null,
  "duration_ms": null,
  "params": { "request": {}, "notes": [] },
  "images": []
}
```

`404` / `not_found` when the id is unknown. Completed jobs include an `images` array in the same shape as `GET /image/{id}`.

### GET /jobs?limit=40&offset=0

Recent jobs, including failures. `limit` is 1–200.

```json
{ "jobs": [], "total": 0, "limit": 40, "offset": 0 }
```

## Images

### GET /history?q=&model=&limit=60&offset=0

Saved images, newest first. `q` matches prompt, negative prompt, model, and seed. `model` is optional: `sdxl` or `flux_schnell`.

```json
{ "images": [], "total": 0, "limit": 60, "offset": 0 }
```

### GET /image/{id}

Metadata for one image: prompt, negative prompt, model, size, steps, cfg, seed, mode, `dry_run`, timestamps, `duration_ms`, and a `metadata` object (workflow name, LoRA, adjustments, ComfyUI prompt id).

URLs on the object:

- `url` — `GET /image/{id}/file` (inline PNG)
- `export_png` — attachment PNG
- `export_jpg` — attachment JPEG, quality 92

### GET /image/{id}/file

The stored PNG.

### GET /image/{id}/export?format=png|jpg

`format=jpeg` is accepted as an alias of `jpg`.

### DELETE /image/{id}

`204`. Removes the database row and the file. `404` if it is already gone.

## GPU

### GET /gpu

Runs `nvidia-smi`. When the tool is missing, `available` is false and `error` explains that. The 8 GB profile stays on so the UI can still show Low-VRAM.

```json
{
  "available": true,
  "name": "NVIDIA GeForce RTX 3050",
  "vram_total_mb": 8192,
  "vram_used_mb": 1024,
  "vram_free_mb": 7168,
  "driver": "560.94",
  "source": "nvidia-smi",
  "low_vram_mode": true,
  "profile": "8gb",
  "error": null
}
```

`profile` is `8gb` when total VRAM is at or under 9216 MB, or when no GPU was found. `low_vram_mode` mirrors the setting, which defaults to true.

## Uploads

### POST /uploads

Multipart field `file`. PNG, JPEG, or WebP, up to 20 MB. Stored as PNG.

`201`:

```json
{ "id": 1, "filename": "abc.png", "original_name": "photo.png", "url": "/uploads/1/file" }
```

### GET /uploads/{id}/file

The PNG.

### DELETE /uploads/{id}

`204`.

## Prompts

### GET /templates

### POST /templates

```json
{ "name": "Cup", "prompt": "a cup", "negative_prompt": "text" }
```

`201` returns the row. Four templates are inserted the first time the database is created.

### DELETE /templates/{id}

`204`.

### GET /favorites

### POST /favorites

```json
{ "title": "Cup", "prompt": "a cup", "negative_prompt": "text" }
```

### DELETE /favorites/{id}

`204`.

## Settings and metadata

### GET /settings

The merged settings object. See [setup.md](setup.md) for the keys.

### PUT /settings

Partial update. Unknown keys are rejected. File names cannot contain slashes. `comfyui_url` must be `http` or `https`. Hosts such as `api.openai.com`, `api.stability.ai`, and `api.replicate.com` return `cloud_api_blocked`.

### GET /health

```json
{
  "status": "ok",
  "version": "0.1.0",
  "comfyui": false,
  "comfyui_url": "http://127.0.0.1:8188",
  "dry_run": false,
  "low_vram": true
}
```

`comfyui` is a short reachability check, cached for a few seconds.

### GET /meta

Version, model list, resolution presets `[512, 768, 1024]`, modes, workflow file stems, and the recommended ComfyUI launch flags.

### GET /updates

If `update_check_url` is set, that URL is fetched. Otherwise, if `github_repo` is `owner/name`, GitHub’s latest release is fetched. If neither is set, the route does not use the network:

```json
{
  "checked": false,
  "update_available": false,
  "current": "0.1.0",
  "latest": null,
  "message": "No update URL configured."
}
```

A network failure sets `offline: true` and `checked: false`. The UI treats that as a soft miss.

## Workflows the API posts

ComfyUI receives the API-format JSON in `workflows/` after the `_studio` block is removed. See [../workflows/README.md](../workflows/README.md).

| Mode | File |
| --- | --- |
| SDXL text-to-image | `workflows/sdxl_text2img.json` |
| SDXL image-to-image | `workflows/sdxl_img2img.json` |
| Upscale | `workflows/sdxl_upscale.json` |
| FLUX.1 Schnell text-to-image | `workflows/flux_schnell_text2img.json` |

LoRA inserts a `LoraLoader` node. ControlNet inserts `ControlNetLoader`, `LoadImage`, and `ControlNetApplyAdvanced`. The upload is sent to ComfyUI’s `/upload/image` first.

Dry-run does not post a workflow. It writes a PNG labeled as a dry run and stores `workflow: "dry_run"` on the image.
