"""REST routes. The process binds to loopback; see app.main."""

from __future__ import annotations

import io
import re
import uuid
from urllib.parse import urlparse

from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, Response
from PIL import Image, UnidentifiedImageError

from . import config, db, gpu, updates
from .jobs import JobError, service
from .schemas import FavoriteIn, GenerateRequest, SettingsUpdate, TemplateIn
from .version import VERSION
from .workflows import list_workflows

router = APIRouter()

_REPO = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")


def _error(status: int, code: str, message: str) -> None:
    raise HTTPException(status_code=status, detail={"code": code, "message": message})


def _job_error(exc: JobError) -> None:
    _error(exc.status, exc.code, exc.message)


def _public_image(row: dict) -> dict:
    image_id = row["id"]
    return {
        "id": image_id,
        "job_id": row["job_id"],
        "prompt": row["prompt"],
        "negative_prompt": row["negative_prompt"],
        "model": row["model"],
        "width": row["width"],
        "height": row["height"],
        "steps": row["steps"],
        "cfg": row["cfg"],
        "seed": row["seed"],
        "mode": row["mode"],
        "dry_run": row["dry_run"],
        "format": row["format"],
        "created_at": row["created_at"],
        "duration_ms": row["duration_ms"],
        "metadata": row["metadata"],
        "url": f"/image/{image_id}/file",
        "export_png": f"/image/{image_id}/export?format=png",
        "export_jpg": f"/image/{image_id}/export?format=jpg",
    }


def _public_job(row: dict) -> dict:
    images = [_public_image(image) for image in db.images_for_job(row["id"])]
    return {
        "job_id": row["id"],
        "status": row["status"],
        "progress": row["progress"],
        "stage": row["stage"],
        "error": row["error"],
        "error_code": row["error_code"],
        "queue_position": db.queue_position(row["id"]),
        "created_at": row["created_at"],
        "started_at": row["started_at"],
        "finished_at": row["finished_at"],
        "duration_ms": row["duration_ms"],
        "params": row["params"],
        "images": images,
    }


def _check_comfy_url(url: str) -> str:
    trimmed = url.strip().rstrip("/")
    parsed = urlparse(trimmed)
    host = (parsed.hostname or "").lower()
    if parsed.scheme not in {"http", "https"} or not host:
        _error(400, "comfyui_url", "ComfyUI URL must be an http(s) address.")
    blocked = config.BLOCKED_COMFY_HOSTS
    if host in blocked or any(host.endswith("." + item) for item in blocked):
        _error(
            400,
            "cloud_api_blocked",
            "That address is a cloud image API. Point Settings at a ComfyUI server on this PC.",
        )
    return trimmed


@router.get("/health")
async def health():
    settings = db.all_settings()
    url = str(settings["comfyui_url"])
    reachable = await service.comfy_reachable(url)
    return {
        "status": "ok",
        "version": VERSION,
        "comfyui": reachable,
        "comfyui_url": url,
        "dry_run": bool(settings["dry_run"]),
        "low_vram": bool(settings["low_vram"]),
    }


@router.get("/meta")
def meta():
    settings = db.all_settings()
    return {
        "version": VERSION,
        "models": [
            {"id": "sdxl", "label": "Stable Diffusion XL", "default": True},
            {"id": "flux_schnell", "label": "FLUX.1 Schnell", "optional": True},
        ],
        "presets": [512, 768, 1024],
        "modes": ["text2img", "img2img", "upscale"],
        "workflows": list_workflows(),
        "low_vram": bool(settings["low_vram"]),
        "comfy_launch_flags": settings["comfy_launch_flags"],
    }


@router.get("/gpu")
def gpu_status():
    settings = db.all_settings()
    return gpu.query_gpu(low_vram=bool(settings["low_vram"]))


@router.post("/generate", status_code=202)
async def generate(body: GenerateRequest):
    settings = db.all_settings()
    if not settings.get("dry_run"):
        _check_comfy_url(str(settings["comfyui_url"]))
    try:
        job, adjusted = await service.submit(body)
    except JobError as exc:
        _job_error(exc)
    return {"job_id": job["id"], "status": job["status"], "adjusted": adjusted.model_dump()}


@router.get("/status/{job_id}")
def status(job_id: str):
    job = db.get_job(job_id)
    if job is None:
        _error(404, "not_found", "No job with that id.")
    return _public_job(job)


@router.get("/history")
def history(
    q: str = "",
    model: str = "",
    limit: int = Query(default=60, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
):
    if model and model not in {"sdxl", "flux_schnell"}:
        _error(400, "model", "model must be sdxl or flux_schnell.")
    rows, total = db.list_images(q.strip(), model, limit, offset)
    return {
        "images": [_public_image(row) for row in rows],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.get("/jobs")
def jobs(
    limit: int = Query(default=40, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
):
    rows, total = db.list_jobs(limit, offset)
    return {"jobs": [_public_job(row) for row in rows], "total": total, "limit": limit, "offset": offset}


@router.get("/image/{image_id}")
def image_metadata(image_id: int):
    row = db.get_image(image_id)
    if row is None:
        _error(404, "not_found", "No image with that id.")
    return _public_image(row)


@router.get("/image/{image_id}/file")
def image_file(image_id: int):
    path = _image_path(image_id)
    return FileResponse(path, media_type="image/png", filename=f"studio-{image_id}.png", content_disposition_type="inline")


@router.get("/image/{image_id}/export")
def image_export(image_id: int, format: str = Query(default="png", pattern="^(png|jpg|jpeg)$")):
    path = _image_path(image_id)
    kind = "jpg" if format in {"jpg", "jpeg"} else "png"
    if kind == "png":
        return FileResponse(
            path,
            media_type="image/png",
            filename=f"studio-{image_id}.png",
            content_disposition_type="attachment",
        )
    try:
        with Image.open(path) as image:
            rgb = image.convert("RGB")
            buffer = io.BytesIO()
            rgb.save(buffer, format="JPEG", quality=92)
    except OSError:
        _error(500, "export", "Could not export that image as JPG.")
    return Response(
        content=buffer.getvalue(),
        media_type="image/jpeg",
        headers={"Content-Disposition": f'attachment; filename="studio-{image_id}.jpg"'},
    )


@router.delete("/image/{image_id}", status_code=204)
def delete_image(image_id: int):
    row = db.delete_image(image_id)
    if row is None:
        _error(404, "not_found", "No image with that id.")
    path = config.output_dir() / row["filename"]
    path.unlink(missing_ok=True)
    return Response(status_code=204)


@router.get("/templates")
def templates():
    return {"templates": db.list_templates()}


@router.post("/templates", status_code=201)
def create_template(body: TemplateIn):
    return db.insert_template(body.name.strip(), body.prompt.strip(), body.negative_prompt.strip())


@router.delete("/templates/{template_id}", status_code=204)
def delete_template(template_id: int):
    if not db.delete_template(template_id):
        _error(404, "not_found", "No template with that id.")
    return Response(status_code=204)


@router.get("/favorites")
def favorites():
    return {"favorites": db.list_favorites()}


@router.post("/favorites", status_code=201)
def create_favorite(body: FavoriteIn):
    return db.insert_favorite(body.title.strip(), body.prompt.strip(), body.negative_prompt.strip())


@router.delete("/favorites/{favorite_id}", status_code=204)
def delete_favorite(favorite_id: int):
    if not db.delete_favorite(favorite_id):
        _error(404, "not_found", "No favorite with that id.")
    return Response(status_code=204)


@router.get("/settings")
def get_settings():
    return db.all_settings()


@router.put("/settings")
def put_settings(body: SettingsUpdate):
    changes = body.model_dump(exclude_none=True)
    if "comfyui_url" in changes:
        changes["comfyui_url"] = _check_comfy_url(changes["comfyui_url"])
    if "github_repo" in changes and changes["github_repo"] and not _REPO.fullmatch(changes["github_repo"]):
        _error(400, "github_repo", "GitHub repo must look like owner/name, or be empty.")
    if "update_check_url" in changes and changes["update_check_url"]:
        parsed = urlparse(changes["update_check_url"].strip())
        if parsed.scheme not in {"http", "https"} or not parsed.hostname:
            _error(400, "update_check_url", "Update URL must be an http(s) address.")
        changes["update_check_url"] = changes["update_check_url"].strip()
    if "comfy_launch_flags" in changes:
        changes["comfy_launch_flags"] = changes["comfy_launch_flags"].strip()
    service._comfy_checked_at = 0.0
    return db.update_settings(changes)


@router.post("/uploads", status_code=201)
async def upload_image(file: UploadFile = File(...)):
    data = await file.read()
    if not data:
        _error(400, "upload", "The file is empty.")
    if len(data) > 20 * 1024 * 1024:
        _error(400, "upload", "Uploads are limited to 20 MB.")
    content_type = (file.content_type or "").split(";", 1)[0].lower()
    if content_type not in {"image/png", "image/jpeg", "image/jpg", "image/webp", "application/octet-stream"}:
        _error(400, "upload", "Upload a PNG, JPG, or WebP image.")
    try:
        with Image.open(io.BytesIO(data)) as image:
            image.load()
            converted = image.convert("RGBA") if "A" in image.getbands() else image.convert("RGB")
            filename = f"{uuid.uuid4().hex}.png"
            path = config.output_dir() / "uploads" / filename
            converted.save(path, "PNG")
    except (UnidentifiedImageError, OSError):
        _error(400, "upload", "That file is not a readable image.")
    row = db.insert_upload(filename, file.filename or filename, "image/png")
    return {
        "id": row["id"],
        "filename": row["filename"],
        "original_name": row["original_name"],
        "url": f"/uploads/{row['id']}/file",
    }


@router.get("/uploads/{upload_id}/file")
def upload_file(upload_id: int):
    row = db.get_upload(upload_id)
    if row is None:
        _error(404, "not_found", "No upload with that id.")
    path = config.output_dir() / "uploads" / row["filename"]
    if not path.is_file():
        _error(404, "not_found", "That upload is missing from disk.")
    return FileResponse(path, media_type="image/png")


@router.delete("/uploads/{upload_id}", status_code=204)
def delete_upload(upload_id: int):
    row = db.delete_upload(upload_id)
    if row is None:
        _error(404, "not_found", "No upload with that id.")
    path = config.output_dir() / "uploads" / row["filename"]
    path.unlink(missing_ok=True)
    return Response(status_code=204)


@router.get("/updates")
async def update_check():
    settings = db.all_settings()
    return await updates.check_updates(settings, service.http)


def _image_path(image_id: int):
    row = db.get_image(image_id)
    if row is None:
        _error(404, "not_found", "No image with that id.")
    path = config.output_dir() / row["filename"]
    if not path.is_file():
        _error(404, "not_found", "The image file is missing from disk.")
    return path
