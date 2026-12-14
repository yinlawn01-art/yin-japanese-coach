"""Small ComfyUI HTTP client. This is the only image backend the app calls."""

from __future__ import annotations

import asyncio
from pathlib import Path

import httpx


class ComfyError(Exception):
    def __init__(self, message: str, code: str = "comfyui_error"):
        super().__init__(message)
        self.code = code


class ComfyClient:
    def __init__(self, base_url: str, client: httpx.AsyncClient):
        self.base_url = base_url.rstrip("/")
        self.client = client

    async def reachable(self) -> bool:
        try:
            response = await self.client.get(f"{self.base_url}/system_stats", timeout=2.0)
        except httpx.HTTPError:
            return False
        return response.status_code == 200

    async def upload_image(self, path: Path) -> str:
        try:
            content = path.read_bytes()
        except OSError as exc:
            raise ComfyError(f"Could not read the upload: {exc}") from exc
        files = {"image": (path.name, content, "application/octet-stream")}
        data = {"overwrite": "true", "type": "input"}
        try:
            response = await self.client.post(f"{self.base_url}/upload/image", files=files, data=data, timeout=60.0)
        except httpx.HTTPError as exc:
            raise ComfyError(f"Could not upload the image to ComfyUI: {exc}", "comfyui_unavailable") from exc
        if response.status_code >= 400:
            raise ComfyError(f"ComfyUI rejected the upload ({response.status_code}).", "comfyui_error")
        body = response.json()
        name = body.get("name")
        if not name:
            raise ComfyError("ComfyUI did not return an upload name.", "comfyui_error")
        subfolder = body.get("subfolder") or ""
        return f"{subfolder}/{name}" if subfolder else name

    async def submit(self, workflow: dict) -> str:
        payload = {"prompt": workflow, "client_id": "local-ai-image-studio"}
        try:
            response = await self.client.post(f"{self.base_url}/prompt", json=payload, timeout=30.0)
        except httpx.HTTPError as exc:
            raise ComfyError(
                "ComfyUI is not reachable. Start it locally and set its URL in Settings. "
                "This app does not call a cloud image API.",
                "comfyui_unavailable",
            ) from exc
        if response.status_code >= 400:
            message = _comfy_message(response) or f"ComfyUI rejected the workflow ({response.status_code})."
            raise ComfyError(message, "comfyui_error")
        body = response.json()
        if body.get("node_errors"):
            raise ComfyError(_format_node_errors(body["node_errors"]), "comfyui_error")
        prompt_id = body.get("prompt_id")
        if not prompt_id:
            raise ComfyError("ComfyUI did not return a prompt id.", "comfyui_error")
        return str(prompt_id)

    async def wait(self, prompt_id: str, on_tick) -> list[dict]:
        elapsed = 0.0
        timeout = 30 * 60
        while elapsed < timeout:
            on_tick(min(90.0, 12.0 + elapsed * 1.5))
            try:
                response = await self.client.get(f"{self.base_url}/history/{prompt_id}", timeout=10.0)
            except httpx.HTTPError as exc:
                raise ComfyError("Lost the connection to ComfyUI while waiting.", "comfyui_unavailable") from exc
            if response.status_code == 200:
                history = response.json()
                entry = history.get(prompt_id)
                if entry:
                    status = entry.get("status") or {}
                    if status.get("status_str") == "error":
                        raise ComfyError(_history_error(status), "comfyui_error")
                    images = _collect_images(entry)
                    if images or status.get("completed"):
                        if not images:
                            raise ComfyError("ComfyUI finished without an image.", "comfyui_error")
                        return images
            await asyncio.sleep(0.6)
            elapsed += 0.6
        raise ComfyError("ComfyUI did not finish within 30 minutes.", "comfyui_timeout")

    async def download(self, image: dict) -> bytes:
        try:
            response = await self.client.get(
                f"{self.base_url}/view",
                params={
                    "filename": image.get("filename", ""),
                    "subfolder": image.get("subfolder", ""),
                    "type": image.get("type", "output"),
                },
                timeout=120.0,
            )
        except httpx.HTTPError as exc:
            raise ComfyError(f"Could not download the image from ComfyUI: {exc}") from exc
        if response.status_code >= 400 or not response.content:
            raise ComfyError("ComfyUI did not return image bytes.", "comfyui_error")
        return response.content


def _collect_images(entry: dict) -> list[dict]:
    found: list[dict] = []
    for node in (entry.get("outputs") or {}).values():
        for image in node.get("images") or []:
            if image.get("filename"):
                found.append(image)
    return found


def _history_error(status: dict) -> str:
    messages = status.get("messages") or []
    for item in messages:
        if isinstance(item, (list, tuple)) and len(item) >= 2 and item[0] == "execution_error":
            detail = item[1]
            if isinstance(detail, dict):
                text = detail.get("exception_message") or detail.get("message")
                if text:
                    return str(text)
    return "ComfyUI reported an execution error."


def _comfy_message(response: httpx.Response) -> str:
    try:
        body = response.json()
    except Exception:
        return ""
    error = body.get("error")
    if isinstance(error, dict):
        return str(error.get("message") or error.get("type") or "")
    if isinstance(error, str):
        return error
    return ""


def _format_node_errors(node_errors: dict) -> str:
    parts: list[str] = []
    for node_id, info in list(node_errors.items())[:3]:
        if isinstance(info, dict):
            errors = info.get("errors") or []
            if errors and isinstance(errors[0], dict):
                parts.append(f"node {node_id}: {errors[0].get('message') or errors[0].get('details')}")
            else:
                parts.append(f"node {node_id}")
    return "ComfyUI rejected the workflow. " + "; ".join(parts)
