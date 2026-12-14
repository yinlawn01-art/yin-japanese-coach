"""Optional update check. A failed network call is a soft miss, not an error page."""

from __future__ import annotations

from typing import Any

import httpx

from .version import VERSION


async def check_updates(settings: dict, client: httpx.AsyncClient | None = None) -> dict[str, Any]:
    url = (settings.get("update_check_url") or "").strip()
    repo = (settings.get("github_repo") or "").strip()
    if not url and not repo:
        return {
            "checked": False,
            "update_available": False,
            "current": VERSION,
            "latest": None,
            "message": "No update URL configured.",
        }
    target = url or f"https://api.github.com/repos/{repo}/releases/latest"
    owns_client = client is None
    http = client or httpx.AsyncClient(timeout=4.0)
    try:
        response = await http.get(target, headers={"Accept": "application/vnd.github+json", "User-Agent": "local-ai-image-studio"})
        response.raise_for_status()
        payload = response.json()
    except (httpx.HTTPError, ValueError):
        return {
            "checked": False,
            "update_available": False,
            "current": VERSION,
            "latest": None,
            "offline": True,
            "message": "Update check failed. You are offline, or the URL did not respond.",
        }
    finally:
        if owns_client:
            await http.aclose()
    latest = _latest_version(payload)
    if not latest:
        return {
            "checked": True,
            "update_available": False,
            "current": VERSION,
            "latest": None,
            "message": "The update feed did not include a version.",
        }
    return {
        "checked": True,
        "update_available": _is_newer(latest, VERSION),
        "current": VERSION,
        "latest": latest.lstrip("v"),
        "message": None,
    }


def _latest_version(payload: Any) -> str | None:
    if isinstance(payload, dict):
        for key in ("tag_name", "version", "latest"):
            value = payload.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
    return None


def _is_newer(latest: str, current: str) -> bool:
    return _tuple(latest) > _tuple(current)


def _tuple(value: str) -> tuple[int, ...]:
    cleaned = value.lstrip("vV").split("-", 1)[0]
    parts: list[int] = []
    for piece in cleaned.split("."):
        digits = ""
        for char in piece:
            if char.isdigit():
                digits += char
            else:
                break
        parts.append(int(digits) if digits else 0)
    return tuple(parts)
