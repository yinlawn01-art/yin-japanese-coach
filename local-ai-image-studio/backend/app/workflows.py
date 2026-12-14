"""Load ComfyUI API-format graphs and patch them for one generation.

Optional LoRA and ControlNet nodes are inserted here. They are hooks: the
weight files stay in the user's ComfyUI model folders.
"""

from __future__ import annotations

import json
from pathlib import Path

from . import config
from .schemas import GenerateRequest

WORKFLOW_FILES = {
    ("sdxl", "text2img"): "sdxl_text2img.json",
    ("sdxl", "img2img"): "sdxl_img2img.json",
    ("sdxl", "upscale"): "sdxl_upscale.json",
    ("flux_schnell", "text2img"): "flux_schnell_text2img.json",
}


class WorkflowError(Exception):
    def __init__(self, message: str, code: str = "workflow"):
        super().__init__(message)
        self.code = code


def list_workflows() -> list[str]:
    folder = config.workflows_dir()
    return sorted(path.stem for path in folder.glob("*.json"))


def build(req: GenerateRequest, settings: dict, *, seed: int, comfy_image: str | None) -> tuple[dict, str]:
    if req.model == "flux_schnell" and req.mode != "text2img":
        raise WorkflowError(
            "FLUX.1 Schnell is wired for text-to-image only. Use SDXL for image-to-image and upscale.",
            "flux_mode",
        )
    if req.model == "flux_schnell" and (req.lora_name or req.controlnet_name):
        raise WorkflowError(
            "LoRA and ControlNet hooks are wired on the SDXL workflows.",
            "flux_hook",
        )
    key = (req.model if req.mode != "upscale" else "sdxl", req.mode)
    filename = WORKFLOW_FILES.get(key)
    if filename is None:
        raise WorkflowError(f"No workflow for {req.model} {req.mode}.", "workflow")
    path = config.workflows_dir() / filename
    if not path.is_file():
        raise WorkflowError(f"Missing workflow file {filename}.", "workflow")
    graph, bindings = _load(path)
    _patch(graph, bindings, req, settings, seed=seed, comfy_image=comfy_image)
    if req.lora_name:
        _inject_lora(graph, bindings, req)
    if req.controlnet_name:
        if not comfy_image:
            raise WorkflowError("ControlNet needs an uploaded image.", "controlnet_image")
        _inject_controlnet(graph, bindings, req, comfy_image)
    return graph, path.stem


def _load(path: Path) -> tuple[dict, dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    studio = data.pop("_studio", {})
    bindings = studio.get("bindings", {})
    # Anything else under _studio is documentation for humans and is not posted.
    return data, bindings


def _node(graph: dict, bindings: dict, role: str) -> dict:
    node_id = bindings.get(role)
    if not node_id or node_id not in graph:
        raise WorkflowError(f"Workflow is missing the '{role}' node.", "workflow")
    return graph[node_id]


def _patch(graph: dict, bindings: dict, req: GenerateRequest, settings: dict, *, seed: int, comfy_image: str | None) -> None:
    low_vram = bool(settings.get("low_vram", True))
    if "checkpoint" in bindings:
        _node(graph, bindings, "checkpoint")["inputs"]["ckpt_name"] = settings["checkpoint_sdxl"]
    if "unet" in bindings:
        unet = settings["checkpoint_flux"]
        node = _node(graph, bindings, "unet")
        node["inputs"]["unet_name"] = unet
        # An fp8 file is already quantized. Casting a bf16 FLUX file down to
        # fp8 is what keeps the optional model inside an 8GB card.
        node["inputs"]["weight_dtype"] = "default" if "fp8" in unet.lower() else "fp8_e4m3fn"
    if "dual_clip" in bindings:
        clip = _node(graph, bindings, "dual_clip")["inputs"]
        clip["clip_name1"] = settings["clip_l"]
        clip["clip_name2"] = settings["t5"]
    if "vae" in bindings:
        _node(graph, bindings, "vae")["inputs"]["vae_name"] = settings["flux_vae"]
    if "positive" in bindings:
        _node(graph, bindings, "positive")["inputs"]["text"] = req.prompt
    if "negative" in bindings:
        _node(graph, bindings, "negative")["inputs"]["text"] = req.negative_prompt
    if "latent" in bindings:
        latent = _node(graph, bindings, "latent")["inputs"]
        latent["width"] = req.width
        latent["height"] = req.height
        latent["batch_size"] = 1
    if "sampler" in bindings:
        sampler = _node(graph, bindings, "sampler")["inputs"]
        sampler["seed"] = seed
        sampler["steps"] = req.steps
        sampler["cfg"] = req.cfg
        if req.mode == "img2img":
            sampler["denoise"] = req.denoise
    if "load_image" in bindings:
        if not comfy_image:
            raise WorkflowError("This workflow needs an uploaded image.", "init_image")
        _node(graph, bindings, "load_image")["inputs"]["image"] = comfy_image
    if "upscale_model" in bindings:
        name = req.upscale_model or settings["upscale_model"]
        _node(graph, bindings, "upscale_model")["inputs"]["model_name"] = name
    if "decode" in bindings:
        _apply_decode(graph, bindings, low_vram)
    if "save" in bindings:
        _node(graph, bindings, "save")["inputs"]["filename_prefix"] = "studio"


def _apply_decode(graph: dict, bindings: dict, low_vram: bool) -> None:
    node = _node(graph, bindings, "decode")
    if low_vram:
        node["class_type"] = "VAEDecodeTiled"
        # tile 512 keeps the SDXL VAE from decoding a full 1024 frame at once.
        node["inputs"]["tile_size"] = 512
        node["inputs"]["overlap"] = 64
        node["inputs"]["temporal_size"] = 64
        node["inputs"]["temporal_overlap"] = 8
    else:
        node["class_type"] = "VAEDecode"
        for key in ("tile_size", "overlap", "temporal_size", "temporal_overlap"):
            node["inputs"].pop(key, None)


def _inject_lora(graph: dict, bindings: dict, req: GenerateRequest) -> None:
    checkpoint = bindings.get("checkpoint")
    sampler = bindings.get("sampler")
    if not checkpoint or not sampler:
        raise WorkflowError("This workflow has no SDXL checkpoint to attach a LoRA to.", "lora")
    graph["40"] = {
        "class_type": "LoraLoader",
        "inputs": {
            "lora_name": req.lora_name,
            "strength_model": req.lora_strength,
            "strength_clip": req.lora_strength,
            "model": [checkpoint, 0],
            "clip": [checkpoint, 1],
        },
    }
    graph[sampler]["inputs"]["model"] = ["40", 0]
    for role in ("positive", "negative"):
        node_id = bindings.get(role)
        if node_id and "clip" in graph[node_id]["inputs"]:
            graph[node_id]["inputs"]["clip"] = ["40", 1]


def _inject_controlnet(graph: dict, bindings: dict, req: GenerateRequest, comfy_image: str) -> None:
    positive = bindings.get("positive")
    negative = bindings.get("negative")
    sampler = bindings.get("sampler")
    if not positive or not negative or not sampler:
        raise WorkflowError("This workflow cannot take a ControlNet hook.", "controlnet")
    graph["50"] = {
        "class_type": "ControlNetLoader",
        "inputs": {"control_net_name": req.controlnet_name},
    }
    graph["51"] = {
        "class_type": "LoadImage",
        "inputs": {"image": comfy_image},
    }
    graph["52"] = {
        "class_type": "ControlNetApplyAdvanced",
        "inputs": {
            "positive": [positive, 0],
            "negative": [negative, 0],
            "control_net": ["50", 0],
            "image": ["51", 0],
            "strength": req.controlnet_strength,
            "start_percent": 0.0,
            "end_percent": 1.0,
        },
    }
    graph[sampler]["inputs"]["positive"] = ["52", 0]
    graph[sampler]["inputs"]["negative"] = ["52", 1]
