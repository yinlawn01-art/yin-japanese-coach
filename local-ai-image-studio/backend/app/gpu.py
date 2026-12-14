"""NVIDIA GPU detection via nvidia-smi. No driver means a clear empty report."""

from __future__ import annotations

import shutil
import subprocess
from typing import Callable

QueryRunner = Callable[[list[str]], subprocess.CompletedProcess[str]]


def parse_nvidia_smi(line: str) -> dict | None:
    parts = [part.strip() for part in line.split(",")]
    if len(parts) < 5:
        return None
    name, total, used, free, driver = parts[:5]
    try:
        total_mb = int(float(total))
        used_mb = int(float(used))
        free_mb = int(float(free))
    except ValueError:
        return None
    return {
        "name": name,
        "vram_total_mb": total_mb,
        "vram_used_mb": used_mb,
        "vram_free_mb": free_mb,
        "driver": driver,
    }


def query_gpu(runner: QueryRunner | None = None, low_vram: bool = True) -> dict:
    command = [
        "nvidia-smi",
        "--query-gpu=name,memory.total,memory.used,memory.free,driver_version",
        "--format=csv,noheader,nounits",
    ]
    if runner is None and shutil.which("nvidia-smi") is None:
        return _empty("nvidia-smi was not found. Install the NVIDIA driver and confirm the GPU in a terminal.", low_vram)

    run = runner or _run_smi
    try:
        completed = run(command)
    except (OSError, subprocess.TimeoutExpired) as exc:
        return _empty(f"nvidia-smi failed: {exc}", low_vram)
    if completed.returncode != 0:
        detail = (completed.stderr or completed.stdout or "nvidia-smi returned an error").strip()
        return _empty(detail, low_vram)
    line = ""
    for candidate in completed.stdout.splitlines():
        if candidate.strip():
            line = candidate.strip()
            break
    parsed = parse_nvidia_smi(line) if line else None
    if parsed is None:
        return _empty("nvidia-smi returned no GPU row.", low_vram)
    total = parsed["vram_total_mb"]
    # 8GB cards report a little under 8192. Treat that class as the low-VRAM profile.
    profile = "8gb" if total <= 9216 else "standard"
    return {
        "available": True,
        "name": parsed["name"],
        "vram_total_mb": total,
        "vram_used_mb": parsed["vram_used_mb"],
        "vram_free_mb": parsed["vram_free_mb"],
        "driver": parsed["driver"],
        "source": "nvidia-smi",
        "low_vram_mode": low_vram,
        "profile": profile,
        "error": None,
    }


def _run_smi(command: list[str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(command, capture_output=True, text=True, timeout=4, check=False)


def _empty(message: str, low_vram: bool) -> dict:
    return {
        "available": False,
        "name": None,
        "vram_total_mb": None,
        "vram_used_mb": None,
        "vram_free_mb": None,
        "driver": None,
        "source": "nvidia-smi",
        "low_vram_mode": low_vram,
        "profile": "8gb",
        "error": message,
    }
