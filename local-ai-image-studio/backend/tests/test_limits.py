from app.gpu import parse_nvidia_smi
from app.limits import plan_request
from app.schemas import GenerateRequest
from app.updates import _is_newer


def _req(**kwargs) -> GenerateRequest:
    base = dict(prompt="a ceramic cup", width=768, height=768, steps=28, cfg=6.5, batch=1, random_seed=False, seed=1)
    base.update(kwargs)
    return GenerateRequest(**base)


def test_sdxl_downscales_oversized_square():
    plan = plan_request(_req(width=1600, height=1600), {"allow_resolution_override": False})
    assert plan.refused is None
    assert plan.width * plan.height <= 1024 * 1024
    assert plan.width % 64 == 0
    assert any("Downscaled" in note for note in plan.notes)


def test_override_still_refuses_a_4k_latent():
    plan = plan_request(_req(width=2048, height=2048), {"allow_resolution_override": True})
    assert plan.refused is not None


def test_flux_pixel_cap_is_tighter_than_sdxl():
    plan = plan_request(_req(model="flux_schnell", width=1024, height=1024, steps=4, cfg=1), {"allow_resolution_override": False})
    assert plan.width * plan.height <= 768 * 768
    assert plan.cfg == 1


def test_batch_at_1024_is_one_image():
    plan = plan_request(_req(width=1024, height=1024, batch=4), {"allow_resolution_override": False})
    assert plan.batch == 1
    assert any("Batch reduced" in note for note in plan.notes)


def test_upscale_input_cap():
    plan = plan_request(
        _req(mode="upscale", prompt="", width=1024, height=1024),
        {"allow_resolution_override": False},
    )
    assert plan.refused is not None


def test_nvidia_smi_parser():
    parsed = parse_nvidia_smi("NVIDIA GeForce RTX 3050, 8192, 1024, 7168, 560.94")
    assert parsed is not None
    assert parsed["name"] == "NVIDIA GeForce RTX 3050"
    assert parsed["vram_total_mb"] == 8192
    assert parsed["vram_free_mb"] == 7168


def test_version_compare():
    assert _is_newer("0.2.0", "0.1.0")
    assert _is_newer("v1.0.0", "0.9.9")
    assert not _is_newer("0.1.0", "0.1.0")
    assert not _is_newer("0.1.0", "0.2.0")
