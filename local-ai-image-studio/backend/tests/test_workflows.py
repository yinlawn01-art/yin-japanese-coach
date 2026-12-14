from app.schemas import GenerateRequest
from app.workflows import build


def _settings() -> dict:
    return {
        "checkpoint_sdxl": "sd_xl_base_1.0.safetensors",
        "checkpoint_flux": "flux1-schnell-fp8.safetensors",
        "clip_l": "clip_l.safetensors",
        "t5": "t5xxl_fp8_e4m3fn.safetensors",
        "flux_vae": "ae.safetensors",
        "upscale_model": "4x-UltraSharp.pth",
        "low_vram": True,
    }


def test_sdxl_graph_is_patched_and_studio_block_is_removed():
    req = GenerateRequest(prompt="red bowl", negative_prompt="blur", width=768, height=768, steps=20, cfg=5, seed=7, random_seed=False)
    graph, name = build(req, _settings(), seed=7, comfy_image=None)
    assert name == "sdxl_text2img"
    assert "_studio" not in graph
    assert graph["6"]["inputs"]["text"] == "red bowl"
    assert graph["7"]["inputs"]["text"] == "blur"
    assert graph["5"]["inputs"]["batch_size"] == 1
    assert graph["3"]["inputs"]["seed"] == 7
    assert graph["8"]["class_type"] == "VAEDecodeTiled"
    assert graph["8"]["inputs"]["tile_size"] == 512


def test_lora_and_controlnet_hooks_rewire_sdxl():
    req = GenerateRequest(
        prompt="red bowl",
        width=768,
        height=768,
        seed=1,
        random_seed=False,
        lora_name="studio.safetensors",
        lora_strength=0.6,
        controlnet_name="canny.safetensors",
        controlnet_strength=0.5,
    )
    graph, _name = build(req, _settings(), seed=1, comfy_image="input.png")
    assert graph["40"]["class_type"] == "LoraLoader"
    assert graph["40"]["inputs"]["lora_name"] == "studio.safetensors"
    assert graph["3"]["inputs"]["model"] == ["40", 0]
    assert graph["6"]["inputs"]["clip"] == ["40", 1]
    assert graph["52"]["class_type"] == "ControlNetApplyAdvanced"
    assert graph["3"]["inputs"]["positive"] == ["52", 0]


def test_flux_refuses_img2img_and_uses_fp8_default_for_fp8_file():
    from app.workflows import WorkflowError

    req = GenerateRequest(prompt="cup", model="flux_schnell", mode="img2img", init_image_id=1, seed=1, random_seed=False)
    try:
        build(req, _settings(), seed=1, comfy_image="input.png")
        assert False, "expected WorkflowError"
    except WorkflowError as exc:
        assert exc.code == "flux_mode"

    text = GenerateRequest(prompt="cup", model="flux_schnell", steps=4, cfg=1, width=768, height=768, seed=3, random_seed=False)
    graph, name = build(text, _settings(), seed=3, comfy_image=None)
    assert name == "flux_schnell_text2img"
    assert graph["12"]["inputs"]["weight_dtype"] == "default"
    assert graph["3"]["inputs"]["cfg"] == 1
    assert "_studio" not in graph


def test_high_vram_decode_is_not_tiled():
    req = GenerateRequest(prompt="cup", width=512, height=512, seed=1, random_seed=False)
    settings = _settings()
    settings["low_vram"] = False
    graph, _name = build(req, settings, seed=1, comfy_image=None)
    assert graph["8"]["class_type"] == "VAEDecode"
    assert "tile_size" not in graph["8"]["inputs"]
