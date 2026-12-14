"""Paths and settings.

The packaged Electron app sets STUDIO_ROOT and STUDIO_DATA_DIR. In a source
checkout those fall back to the repository folders.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

DEFAULTS: dict[str, object] = {
    "comfyui_url": "http://127.0.0.1:8188",
    "dry_run": False,
    "low_vram": True,
    "allow_resolution_override": False,
    "checkpoint_sdxl": "sd_xl_base_1.0.safetensors",
    "checkpoint_flux": "flux1-schnell-fp8.safetensors",
    "clip_l": "clip_l.safetensors",
    "t5": "t5xxl_fp8_e4m3fn.safetensors",
    "flux_vae": "ae.safetensors",
    "upscale_model": "4x-UltraSharp.pth",
    "update_check_url": "",
    "github_repo": "",
    "comfy_launch_flags": "--lowvram --fp16-vae",
}

# Image APIs this desktop app must never be pointed at.
BLOCKED_COMFY_HOSTS = (
    "api.openai.com",
    "api.stability.ai",
    "generativelanguage.googleapis.com",
    "api.replicate.com",
    "fal.ai",
    "api.bfl.ai",
    "api.bfl.ml",
)


def studio_root() -> Path:
    env = os.environ.get("STUDIO_ROOT")
    if env:
        return Path(env).resolve()
    return Path(__file__).resolve().parents[2]


def data_dir() -> Path:
    env = os.environ.get("STUDIO_DATA_DIR")
    path = Path(env).resolve() if env else studio_root() / "data"
    path.mkdir(parents=True, exist_ok=True)
    return path


def output_dir() -> Path:
    env = os.environ.get("STUDIO_OUTPUT_DIR")
    if env:
        path = Path(env).resolve()
    elif os.environ.get("STUDIO_DATA_DIR"):
        path = data_dir() / "outputs"
    else:
        path = studio_root() / "outputs"
    path.mkdir(parents=True, exist_ok=True)
    (path / "uploads").mkdir(parents=True, exist_ok=True)
    return path


def database_path() -> Path:
    return data_dir() / "studio.db"


def schema_path() -> Path:
    return studio_root() / "database" / "schema.sql"


def workflows_dir() -> Path:
    return studio_root() / "workflows"


def settings_file() -> Path:
    return studio_root() / "config" / "settings.json"


def file_settings() -> dict[str, object]:
    path = settings_file()
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    if not isinstance(data, dict):
        return {}
    return {key: data[key] for key in DEFAULTS if key in data}


def api_host() -> str:
    return os.environ.get("STUDIO_HOST", "127.0.0.1")


def api_port() -> int:
    raw = os.environ.get("STUDIO_PORT", "8765")
    try:
        return int(raw)
    except ValueError:
        return 8765
