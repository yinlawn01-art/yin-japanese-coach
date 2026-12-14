"""VRAM guards for an 8GB NVIDIA GPU (RTX 3050 class).

SDXL at 1024 square in fp16 fits only with tiled VAE and ComfyUI --lowvram.
A latent batch, a second concurrent sampler, or FLUX past 768 square usually
does not. Those caps live here. The worker still runs a batch as separate
images so the card never sees batch_size > 1.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from .schemas import GenerateRequest

SDXL_MAX_PIXELS = 1024 * 1024
FLUX_MAX_PIXELS = 768 * 768
# A settings override may pass the profile cap. This ceiling still rejects a
# typo that would lock an 8GB card (for example 2048 square).
HARD_MAX_EDGE = 1536
HARD_MAX_PIXELS = 1536 * 1280


@dataclass
class Plan:
    width: int
    height: int
    batch: int
    steps: int
    cfg: float
    upscale_factor: int
    notes: list[str]
    refused: str | None = None


def snap64(value: int) -> int:
    snapped = int(round(value / 64.0)) * 64
    return max(64, snapped)


def _fit_pixels(width: int, height: int, max_pixels: int) -> tuple[int, int, bool]:
    if width * height <= max_pixels:
        return width, height, False
    scale = math.sqrt(max_pixels / float(width * height))
    fitted_w = snap64(max(64, int(width * scale)))
    fitted_h = snap64(max(64, int(height * scale)))
    while fitted_w * fitted_h > max_pixels and (fitted_w > 64 or fitted_h > 64):
        if fitted_w >= fitted_h and fitted_w > 64:
            fitted_w -= 64
        elif fitted_h > 64:
            fitted_h -= 64
        else:
            break
    return fitted_w, fitted_h, True


def max_batch(model: str, width: int, height: int) -> int:
    # Sequential images still cost time and disk. The cap is about peak VRAM:
    # 1024 SDXL is one image; FLUX on 8GB is one image at the smaller cap.
    if model == "flux_schnell":
        return 1
    edge = max(width, height)
    if edge >= 1024:
        return 1
    if edge >= 768:
        return 2
    return 4


def plan_request(req: GenerateRequest, settings: dict) -> Plan:
    notes: list[str] = []
    width = snap64(req.width)
    height = snap64(req.height)
    if width != req.width or height != req.height:
        notes.append(f"Snapped size to multiples of 64 ({width}×{height}).")

    override = bool(settings.get("allow_resolution_override"))
    steps = req.steps
    cfg = float(req.cfg)
    batch = req.batch
    factor = req.upscale_factor

    if req.mode == "upscale":
        # The ComfyUI graph uses the upscale model's own scale (often 4×).
        # A 1024 input then becomes 4096, which is a bad bet on 8GB, so the
        # input edge is capped before the job is queued.
        if not override and max(width, height) > 768:
            return Plan(
                width, height, 1, steps, cfg, factor, notes,
                refused=(
                    "Upscale inputs are capped at 768 on the long edge for an 8GB GPU, "
                    "because a 4× model would emit about 3072. Use a smaller image, "
                    "or turn on resolution override in Settings."
                ),
            )
        if max(width, height) > 1024:
            return Plan(
                width, height, 1, steps, cfg, factor, notes,
                refused="Upscale inputs stay at or under 1024 on the long edge, including with the override.",
            )
        if not override and factor != 2:
            notes.append(
                "The shipped upscale workflow follows the model file's native scale. "
                "The factor here is only used by dry-run previews."
            )
        return Plan(width, height, 1, steps, cfg, factor, notes)

    profile_pixels = SDXL_MAX_PIXELS if req.model == "sdxl" else FLUX_MAX_PIXELS
    if not override:
        fitted_w, fitted_h, changed = _fit_pixels(width, height, profile_pixels)
        if changed:
            label = "SDXL" if req.model == "sdxl" else "FLUX.1 Schnell"
            notes.append(
                f"Downscaled {width}×{height} to {fitted_w}×{fitted_h}. "
                f"{label} on 8GB stays at or under {profile_pixels} pixels unless you override it."
            )
            width, height = fitted_w, fitted_h
    elif max(width, height) > HARD_MAX_EDGE or width * height > HARD_MAX_PIXELS:
        return Plan(
            width, height, batch, steps, cfg, factor, notes,
            refused=(
                f"Refused {width}×{height}. Even with the resolution override, "
                f"the long edge stays at or under {HARD_MAX_EDGE} so an 8GB card is not asked for a 4K latent."
            ),
        )

    if req.model == "flux_schnell":
        step_cap = 12 if override else 8
        if steps > step_cap:
            notes.append(f"FLUX.1 Schnell steps capped at {step_cap} for 8GB.")
            steps = step_cap
        if cfg != 1:
            notes.append("FLUX.1 Schnell runs at CFG 1. The workflow applies Flux guidance separately.")
            cfg = 1.0
    else:
        step_cap = 60 if override else 40
        if steps > step_cap:
            notes.append(f"SDXL steps capped at {step_cap}.")
            steps = step_cap

    batch_cap = 8 if override else max_batch(req.model, width, height)
    if batch > batch_cap:
        notes.append(
            f"Batch reduced from {batch} to {batch_cap}. "
            "Each image is sampled alone so the 8GB card is not given a latent batch."
        )
        batch = batch_cap

    return Plan(width, height, batch, steps, cfg, factor, notes)
