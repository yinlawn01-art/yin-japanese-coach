"""One GPU worker. A second heavy job waits; it does not run beside the first."""

from __future__ import annotations

import asyncio
import logging
import secrets
import time
import uuid
from pathlib import Path

import httpx

from . import comfy, config, db, workflows
from .comfy import ComfyError
from .limits import plan_request
from .placeholders import render_placeholder
from .schemas import Adjustment, GenerateRequest
from .workflows import WorkflowError

logger = logging.getLogger("studio.jobs")

COMFY_OFFLINE = (
    "ComfyUI is not reachable. Install it locally, start it, and set its URL in Settings. "
    "This app does not call a cloud image API."
)


class JobError(Exception):
    def __init__(self, message: str, code: str, status: int = 400):
        super().__init__(message)
        self.message = message
        self.code = code
        self.status = status


class GenerationService:
    def __init__(self) -> None:
        self.queue: asyncio.Queue[str | None] = asyncio.Queue()
        self.task: asyncio.Task | None = None
        self.http: httpx.AsyncClient | None = None
        self._comfy_checked_at = 0.0
        self._comfy_ok = False
        self._comfy_url = ""

    def reset(self) -> None:
        self.queue = asyncio.Queue()
        self.task = None
        self.http = None
        self._comfy_checked_at = 0.0
        self._comfy_ok = False
        self._comfy_url = ""

    async def start(self) -> None:
        db.init()
        db.fail_unfinished("The app restarted before this job finished.")
        if self.http is None:
            self.http = httpx.AsyncClient()
        if self.task is None or self.task.done():
            self.task = asyncio.create_task(self._worker())

    async def stop(self) -> None:
        if self.task is not None and not self.task.done():
            await self.queue.put(None)
            try:
                await asyncio.wait_for(self.task, timeout=5)
            except asyncio.TimeoutError:
                self.task.cancel()
        self.task = None
        if self.http is not None:
            await self.http.aclose()
            self.http = None

    async def submit(self, req: GenerateRequest) -> tuple[dict, Adjustment]:
        settings = db.all_settings()
        self._validate(req)
        # Image-to-image and upscale spend VRAM on the file's pixels, not the
        # number sitting in the form. Measure the upload before applying the cap.
        source = _source_file(req)
        sizing = req
        if source is not None and req.mode in ("img2img", "upscale"):
            from PIL import Image

            with Image.open(source) as image:
                sizing = req.model_copy(
                    update={
                        "width": max(64, min(2048, image.width)),
                        "height": max(64, min(2048, image.height)),
                    }
                )
        plan = plan_request(sizing, settings)
        if plan.refused:
            raise JobError(plan.refused, "vram_limit", 400)
        seed = secrets.randbelow(2**32 - 8) if req.random_seed else req.seed % (2**32 - 8)
        adjusted_req = sizing.model_copy(
            update={
                "width": plan.width,
                "height": plan.height,
                "batch": plan.batch,
                "steps": plan.steps,
                "cfg": plan.cfg,
                "upscale_factor": plan.upscale_factor,
                "seed": seed,
                "random_seed": False,
            }
        )
        try:
            # Build once up front so a FLUX img2img request fails before it is queued.
            workflows.build(
                adjusted_req,
                settings,
                seed=seed,
                comfy_image="input.png" if _needs_image(adjusted_req) else None,
            )
        except WorkflowError as exc:
            raise JobError(str(exc), exc.code, 400) from exc
        if not settings.get("dry_run"):
            if not await self.comfy_reachable(str(settings["comfyui_url"])):
                raise JobError(COMFY_OFFLINE, "comfyui_unavailable", 503)
        fitted: Path | None = None
        if source is not None and (req.mode in ("img2img", "upscale") or req.controlnet_name):
            fitted = _fit_source(source, plan.width, plan.height)
            if fitted != source:
                plan.notes.append(f"Resized the upload to {plan.width}×{plan.height} before sampling.")
        params = {
            "request": adjusted_req.model_dump(),
            "notes": plan.notes,
            "fitted_upload": None if fitted is None else str(fitted),
            "low_vram": bool(settings.get("low_vram", True)),
        }
        job = db.insert_job(str(uuid.uuid4()), params)
        await self.queue.put(job["id"])
        adjustment = Adjustment(
            width=plan.width,
            height=plan.height,
            batch=plan.batch,
            steps=plan.steps,
            cfg=plan.cfg,
            notes=plan.notes,
        )
        return job, adjustment

    async def comfy_reachable(self, url: str, *, force: bool = False) -> bool:
        now = time.monotonic()
        if not force and url == self._comfy_url and now - self._comfy_checked_at < 5:
            return self._comfy_ok
        if self.http is None:
            self.http = httpx.AsyncClient()
        ok = await comfy.ComfyClient(url, self.http).reachable()
        self._comfy_checked_at = now
        self._comfy_url = url
        self._comfy_ok = ok
        return ok

    def _validate(self, req: GenerateRequest) -> None:
        if req.model == "flux_schnell" and req.mode != "text2img":
            raise JobError(
                "FLUX.1 Schnell is wired for text-to-image only. Use SDXL for image-to-image and upscale.",
                "flux_mode",
                400,
            )
        if req.model == "flux_schnell" and (req.lora_name or req.controlnet_name):
            raise JobError("LoRA and ControlNet hooks are wired on the SDXL workflows.", "flux_hook", 400)
        if req.mode != "upscale" and not req.prompt:
            raise JobError("Enter a prompt.", "prompt", 422)
        if _needs_image(req):
            if req.init_image_id is None:
                raise JobError("Upload an image for image-to-image, upscale, or ControlNet.", "init_image", 422)
            upload = db.get_upload(req.init_image_id)
            path = _upload_path(upload) if upload else None
            if path is None or not path.is_file():
                raise JobError("That upload is no longer on disk.", "init_image", 404)

    async def _worker(self) -> None:
        while True:
            job_id = await self.queue.get()
            try:
                if job_id is None:
                    return
                await self._run(job_id)
            finally:
                self.queue.task_done()

    async def _run(self, job_id: str) -> None:
        try:
            await self._execute(job_id)
        except Exception:
            logger.exception("job %s crashed", job_id)
            current = db.get_job(job_id)
            if current and current["status"] not in ("completed", "failed"):
                db.update_job(
                    job_id,
                    status="failed",
                    stage="failed",
                    error="The job failed before it could save an image.",
                    error_code="internal",
                    finished_at=db.utcnow(),
                )

    async def _execute(self, job_id: str) -> None:
        job = db.get_job(job_id)
        if job is None or job["status"] != "queued":
            return
        started = time.perf_counter()
        db.update_job(job_id, status="running", stage="starting", progress=5, started_at=db.utcnow())
        params = job["params"]
        req = GenerateRequest.model_validate(params["request"])
        settings = db.all_settings()
        try:
            fitted = params.get("fitted_upload")
            source = Path(fitted) if fitted else _source_file(req)
            comfy_name: str | None = None
            if not settings.get("dry_run") and source is not None:
                db.update_job(job_id, stage="uploading", progress=8)
                client = comfy.ComfyClient(str(settings["comfyui_url"]), self._client())
                comfy_name = await client.upload_image(source)
            for index in range(req.batch):
                await self._one(
                    job_id,
                    req,
                    settings,
                    seed=req.seed + index,
                    index=index,
                    source=source,
                    comfy_name=comfy_name,
                )
        except (ComfyError, WorkflowError) as exc:
            db.update_job(
                job_id,
                status="failed",
                stage="failed",
                error=str(exc),
                error_code=exc.code,
                finished_at=db.utcnow(),
                duration_ms=_elapsed_ms(started),
            )
            return
        db.update_job(
            job_id,
            status="completed",
            stage="completed",
            progress=100,
            finished_at=db.utcnow(),
            duration_ms=_elapsed_ms(started),
        )

    async def _one(
        self,
        job_id: str,
        req: GenerateRequest,
        settings: dict,
        *,
        seed: int,
        index: int,
        source: Path | None,
        comfy_name: str | None,
    ) -> None:
        span = 100 / req.batch
        base = index * span
        label = f"Image {index + 1} of {req.batch}"
        db.update_job(job_id, stage=label, progress=base + 10)
        image_started = time.perf_counter()
        filename = f"{uuid.uuid4().hex}.png"
        path = config.output_dir() / filename
        workflow_name = ""
        prompt_id = None
        if settings.get("dry_run"):
            workflow_name = "dry_run"
            await asyncio.sleep(0.05)
            db.update_job(job_id, stage=f"{label} — dry run", progress=base + span * 0.6)
            out_w, out_h = req.width, req.height
            preview_scale = 1
            if req.mode == "upscale":
                preview_scale = req.upscale_factor
                out_w *= preview_scale
                out_h *= preview_scale
            lines = [
                req.prompt or "Upscale",
                f"{req.model}  {req.width}x{req.height}  seed {seed}",
            ]
            render_placeholder(
                path,
                width=out_w,
                height=out_h,
                lines=lines,
                source=source,
                scale=preview_scale,
            )
            await asyncio.sleep(0.05)
        else:
            client = comfy.ComfyClient(str(settings["comfyui_url"]), self._client())
            graph, workflow_name = workflows.build(
                req,
                settings,
                seed=seed,
                comfy_image=comfy_name if _needs_image(req) else None,
            )

            def on_tick(progress: float) -> None:
                db.update_job(job_id, stage=f"{label} — ComfyUI", progress=base + span * (progress / 100))

            prompt_id = await client.submit(graph)
            images = await client.wait(prompt_id, on_tick)
            chosen = next((item for item in reversed(images) if item.get("type", "output") == "output"), images[-1])
            path.write_bytes(await client.download(chosen))
        record = _record(
            job_id=job_id,
            req=req,
            settings=settings,
            seed=seed,
            index=index,
            filename=filename,
            path=path,
            workflow_name=workflow_name,
            prompt_id=prompt_id,
            duration_ms=_elapsed_ms(image_started),
            notes=db.get_job(job_id)["params"].get("notes", []) if db.get_job(job_id) else [],
        )
        db.insert_image(record)
        db.update_job(job_id, progress=base + span)

    def _client(self) -> httpx.AsyncClient:
        if self.http is None:
            self.http = httpx.AsyncClient()
        return self.http


def _needs_image(req: GenerateRequest) -> bool:
    return req.mode in ("img2img", "upscale") or bool(req.controlnet_name)


def _source_file(req: GenerateRequest) -> Path | None:
    if not _needs_image(req) or req.init_image_id is None:
        return None
    upload = db.get_upload(req.init_image_id)
    return _upload_path(upload)


def _upload_path(upload: dict | None) -> Path | None:
    if upload is None:
        return None
    return config.output_dir() / "uploads" / upload["filename"]


def _fit_source(source: Path, width: int, height: int) -> Path:
    from PIL import Image

    with Image.open(source) as image:
        if image.width == width and image.height == height:
            return source
        fitted = image.convert("RGB").resize((width, height), Image.Resampling.LANCZOS)
    dest = source.with_name(f"{source.stem}-{width}x{height}.png")
    fitted.save(dest, "PNG")
    return dest


def _elapsed_ms(started: float) -> int:
    return int((time.perf_counter() - started) * 1000)


def _record(
    *,
    job_id: str,
    req: GenerateRequest,
    settings: dict,
    seed: int,
    index: int,
    filename: str,
    path: Path,
    workflow_name: str,
    prompt_id: str | None,
    duration_ms: int,
    notes: list,
) -> dict:
    from PIL import Image

    with Image.open(path) as image:
        width, height = image.size
    metadata = {
        "prompt": req.prompt,
        "negative_prompt": req.negative_prompt,
        "model": req.model,
        "mode": req.mode,
        "width": width,
        "height": height,
        "steps": req.steps,
        "cfg": req.cfg,
        "seed": seed,
        "batch_index": index,
        "batch_count": req.batch,
        "denoise": req.denoise,
        "lora_name": req.lora_name,
        "lora_strength": req.lora_strength,
        "controlnet_name": req.controlnet_name,
        "controlnet_strength": req.controlnet_strength,
        "upscale_model": req.upscale_model or settings.get("upscale_model"),
        "dry_run": bool(settings.get("dry_run")),
        "low_vram": bool(settings.get("low_vram", True)),
        "adjustments": notes,
        "workflow": workflow_name,
        "comfy_prompt_id": prompt_id,
        "init_image_id": req.init_image_id,
    }
    return {
        "job_id": job_id,
        "prompt": req.prompt,
        "negative_prompt": req.negative_prompt,
        "model": req.model,
        "width": width,
        "height": height,
        "steps": req.steps,
        "cfg": req.cfg,
        "seed": seed,
        "filename": filename,
        "mode": req.mode,
        "dry_run": bool(settings.get("dry_run")),
        "metadata": metadata,
        "created_at": db.utcnow(),
        "duration_ms": duration_ms,
    }


service = GenerationService()
