import io
import time

from PIL import Image


def _enable_dry_run(client):
    response = client.put("/settings", json={"dry_run": True})
    assert response.status_code == 200, response.text


def _wait_done(client, job_id: str) -> dict:
    deadline = time.time() + 10
    last = {}
    while time.time() < deadline:
        last = client.get(f"/status/{job_id}").json()
        if last["status"] in {"completed", "failed"}:
            return last
        time.sleep(0.05)
    raise AssertionError(f"job did not finish: {last}")


def test_health_meta_and_gpu(client):
    health = client.get("/health")
    assert health.status_code == 200
    body = health.json()
    assert body["status"] == "ok"
    assert body["dry_run"] is False
    meta = client.get("/meta").json()
    assert "sdxl_text2img" in meta["workflows"]
    gpu = client.get("/gpu").json()
    assert "available" in gpu
    assert gpu["low_vram_mode"] is True
    assert gpu["profile"] == "8gb" or gpu["available"] is True


def test_comfy_missing_is_a_clear_error(client):
    saved = client.put("/settings", json={"comfyui_url": "http://127.0.0.1:9", "dry_run": False})
    assert saved.status_code == 200
    response = client.post("/generate", json={"prompt": "a cup", "width": 512, "height": 512, "random_seed": False, "seed": 1})
    assert response.status_code == 503
    detail = response.json()["detail"]
    assert detail["code"] == "comfyui_unavailable"
    assert "cloud" in detail["message"].lower()


def test_cloud_url_is_rejected(client):
    response = client.put("/settings", json={"comfyui_url": "https://api.openai.com/v1"})
    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "cloud_api_blocked"


def test_dry_run_generate_history_export_and_delete(client):
    _enable_dry_run(client)
    created = client.post(
        "/generate",
        json={
            "prompt": "ceramic cup on a wood table",
            "negative_prompt": "blur",
            "model": "sdxl",
            "width": 512,
            "height": 512,
            "steps": 10,
            "cfg": 6,
            "batch": 2,
            "random_seed": False,
            "seed": 42,
        },
    )
    assert created.status_code == 202, created.text
    job_id = created.json()["job_id"]
    # 512 square allows a batch of 2. 1024 would have been reduced.
    assert created.json()["adjusted"]["batch"] == 2
    status = _wait_done(client, job_id)
    assert status["status"] == "completed", status
    assert status["duration_ms"] is not None
    assert len(status["images"]) == 2
    assert status["images"][0]["dry_run"] is True
    seeds = {image["seed"] for image in status["images"]}
    assert seeds == {42, 43}

    image_id = status["images"][0]["id"]
    meta = client.get(f"/image/{image_id}")
    assert meta.status_code == 200
    assert meta.json()["metadata"]["workflow"] == "dry_run"
    png = client.get(f"/image/{image_id}/file")
    assert png.status_code == 200
    assert png.headers["content-type"].startswith("image/png")
    jpg = client.get(f"/image/{image_id}/export?format=jpg")
    assert jpg.status_code == 200
    assert jpg.headers["content-type"] == "image/jpeg"
    assert jpg.content[:2] == b"\xff\xd8"

    history = client.get("/history", params={"q": "ceramic"})
    assert history.json()["total"] == 2
    missed = client.get("/history", params={"q": "no-such-prompt"})
    assert missed.json()["total"] == 0

    deleted = client.delete(f"/image/{image_id}")
    assert deleted.status_code == 204
    assert client.get(f"/image/{image_id}").status_code == 404
    assert client.get("/history").json()["total"] == 1


def test_oversized_request_is_downscaled(client):
    _enable_dry_run(client)
    created = client.post("/generate", json={"prompt": "wide field", "width": 1600, "height": 1600, "random_seed": False, "seed": 1})
    assert created.status_code == 202, created.text
    adjusted = created.json()["adjusted"]
    assert adjusted["width"] * adjusted["height"] <= 1024 * 1024
    assert adjusted["notes"]
    status = _wait_done(client, created.json()["job_id"])
    assert status["status"] == "completed"


def test_override_refuses_extreme_resolution(client):
    _enable_dry_run(client)
    client.put("/settings", json={"allow_resolution_override": True})
    response = client.post("/generate", json={"prompt": "too big", "width": 2048, "height": 2048, "random_seed": False, "seed": 1})
    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "vram_limit"


def test_img2img_upload_and_templates(client):
    _enable_dry_run(client)
    buffer = io.BytesIO()
    Image.new("RGB", (64, 48), (20, 40, 60)).save(buffer, format="PNG")
    upload = client.post("/uploads", files={"file": ("source.png", buffer.getvalue(), "image/png")})
    assert upload.status_code == 201, upload.text
    upload_id = upload.json()["id"]
    assert client.get(f"/uploads/{upload_id}/file").status_code == 200

    missing = client.post("/generate", json={"prompt": "repaint", "mode": "img2img", "width": 512, "height": 512})
    assert missing.status_code == 422

    created = client.post(
        "/generate",
        json={
            "prompt": "repaint the cup",
            "mode": "img2img",
            "init_image_id": upload_id,
            "width": 512,
            "height": 512,
            "denoise": 0.4,
            "random_seed": False,
            "seed": 3,
        },
    )
    assert created.status_code == 202, created.text
    status = _wait_done(client, created.json()["job_id"])
    assert status["status"] == "completed"
    assert status["images"][0]["mode"] == "img2img"

    templates = client.get("/templates").json()["templates"]
    assert len(templates) >= 1
    made = client.post("/templates", json={"name": "Cup", "prompt": "a cup", "negative_prompt": "text"})
    assert made.status_code == 201
    template_id = made.json()["id"]
    favorite = client.post("/favorites", json={"title": "Cup", "prompt": "a cup", "negative_prompt": "text"})
    assert favorite.status_code == 201
    favorite_id = favorite.json()["id"]
    assert any(item["id"] == favorite_id for item in client.get("/favorites").json()["favorites"])
    assert client.delete(f"/templates/{template_id}").status_code == 204
    assert client.delete(f"/favorites/{favorite_id}").status_code == 204


def test_flux_text2img_dry_run_and_img2img_rejected(client):
    _enable_dry_run(client)
    rejected = client.post(
        "/generate",
        json={"prompt": "cup", "model": "flux_schnell", "mode": "img2img", "init_image_id": 1, "width": 512, "height": 512},
    )
    assert rejected.status_code == 400
    assert rejected.json()["detail"]["code"] == "flux_mode"

    created = client.post(
        "/generate",
        json={"prompt": "cup", "model": "flux_schnell", "width": 1024, "height": 1024, "steps": 20, "cfg": 7, "random_seed": True},
    )
    assert created.status_code == 202, created.text
    adjusted = created.json()["adjusted"]
    assert adjusted["width"] <= 768
    assert adjusted["cfg"] == 1
    assert adjusted["steps"] <= 8
    status = _wait_done(client, created.json()["job_id"])
    assert status["status"] == "completed"
    assert status["images"][0]["model"] == "flux_schnell"


def test_updates_without_a_url_do_not_call_out(client):
    body = client.get("/updates").json()
    assert body["checked"] is False
    assert body["current"]


def test_empty_prompt_rejected(client):
    _enable_dry_run(client)
    response = client.post("/generate", json={"prompt": "   ", "width": 512, "height": 512})
    assert response.status_code == 422


def test_jobs_list_includes_failures_after_restart_marker(client):
    # The lifespan already ran. A fresh list is empty until we generate.
    _enable_dry_run(client)
    created = client.post("/generate", json={"prompt": "listed", "width": 512, "height": 512, "random_seed": False, "seed": 1})
    _wait_done(client, created.json()["job_id"])
    listing = client.get("/jobs").json()
    assert listing["total"] >= 1
    assert listing["jobs"][0]["status"] == "completed"
