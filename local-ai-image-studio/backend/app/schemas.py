"""Request and response models for the local API."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator

ModelName = Literal["sdxl", "flux_schnell"]
ModeName = Literal["text2img", "img2img", "upscale"]


class GenerateRequest(BaseModel):
    prompt: str = Field(default="", max_length=4000)
    negative_prompt: str = Field(default="", max_length=4000)
    model: ModelName = "sdxl"
    width: int = 768
    height: int = 768
    steps: int = Field(default=28, ge=1, le=80)
    cfg: float = Field(default=6.5, ge=0, le=30)
    seed: int = Field(default=0, ge=0, le=2**32 - 1)
    random_seed: bool = True
    batch: int = Field(default=1, ge=1, le=8)
    mode: ModeName = "text2img"
    init_image_id: int | None = None
    denoise: float = Field(default=0.55, ge=0.05, le=1)
    lora_name: str | None = None
    lora_strength: float = Field(default=0.8, ge=0, le=2)
    controlnet_name: str | None = None
    controlnet_strength: float = Field(default=0.7, ge=0, le=2)
    upscale_model: str | None = None
    upscale_factor: int = Field(default=2, ge=2, le=4)

    @field_validator("prompt", "negative_prompt", "lora_name", "controlnet_name", "upscale_model", mode="before")
    @classmethod
    def strip_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        trimmed = value.strip()
        return trimmed

    @field_validator("width", "height")
    @classmethod
    def dimension_bounds(cls, value: int) -> int:
        if value < 64 or value > 2048:
            raise ValueError("width and height must be between 64 and 2048")
        return value

    @field_validator("lora_name", "controlnet_name", "upscale_model", mode="before")
    @classmethod
    def filename_only(cls, value: str | None) -> str | None:
        if not value:
            return None
        if "/" in value or "\\" in value or value.startswith("."):
            raise ValueError("model hooks take a file name, not a path")
        return value


class Adjustment(BaseModel):
    width: int
    height: int
    batch: int
    steps: int
    cfg: float
    notes: list[str] = Field(default_factory=list)


class GenerateResponse(BaseModel):
    job_id: str
    status: str
    adjusted: Adjustment


class TemplateIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    prompt: str = Field(min_length=1, max_length=4000)
    negative_prompt: str = Field(default="", max_length=4000)


class FavoriteIn(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    prompt: str = Field(min_length=1, max_length=4000)
    negative_prompt: str = Field(default="", max_length=4000)


class SettingsUpdate(BaseModel):
    comfyui_url: str | None = None
    dry_run: bool | None = None
    low_vram: bool | None = None
    allow_resolution_override: bool | None = None
    checkpoint_sdxl: str | None = None
    checkpoint_flux: str | None = None
    clip_l: str | None = None
    t5: str | None = None
    flux_vae: str | None = None
    upscale_model: str | None = None
    update_check_url: str | None = None
    github_repo: str | None = None
    comfy_launch_flags: str | None = None

    @field_validator(
        "checkpoint_sdxl",
        "checkpoint_flux",
        "clip_l",
        "t5",
        "flux_vae",
        "upscale_model",
    )
    @classmethod
    def checkpoint_filename(cls, value: str | None) -> str | None:
        if value is None:
            return None
        trimmed = value.strip()
        if not trimmed or "/" in trimmed or "\\" in trimmed:
            raise ValueError("checkpoint settings must be file names")
        return trimmed
