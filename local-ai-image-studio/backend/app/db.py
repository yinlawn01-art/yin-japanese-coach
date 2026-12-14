"""SQLite access. The schema file in database/schema.sql is the source of truth."""

from __future__ import annotations

import json
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Iterator

from . import config

_lock = threading.Lock()
_conn: sqlite3.Connection | None = None


def utcnow() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def reset() -> None:
    """Close the connection so tests can point at a fresh data directory."""
    global _conn
    with _lock:
        if _conn is not None:
            _conn.close()
            _conn = None


def connect() -> sqlite3.Connection:
    global _conn
    if _conn is None:
        path = config.database_path()
        conn = sqlite3.connect(path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("PRAGMA journal_mode = WAL")
        schema = config.schema_path().read_text(encoding="utf-8")
        conn.executescript(schema)
        conn.commit()
        _conn = conn
    return _conn


@contextmanager
def transaction() -> Iterator[sqlite3.Connection]:
    conn = connect()
    with _lock:
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise


def _rows(sql: str, params: tuple = ()) -> list[dict]:
    with _lock:
        conn = connect()
        found = conn.execute(sql, params).fetchall()
    return [dict(row) for row in found]


def _one(sql: str, params: tuple = ()) -> dict | None:
    with _lock:
        conn = connect()
        row = conn.execute(sql, params).fetchone()
    return dict(row) if row else None


def init() -> None:
    connect()
    _seed_templates()


def _seed_templates() -> None:
    if get_setting("_templates_seeded") is not None:
        return
    existing = _one("SELECT COUNT(*) AS n FROM prompt_templates")
    if existing and existing["n"] == 0:
        samples = [
            (
                "Window portrait",
                "natural window light portrait, 85mm lens, shallow depth of field, realistic skin, dark background",
                "cartoon, extra fingers, watermark, blurry, plastic skin",
            ),
            (
                "Product photo",
                "studio product photograph on a seamless warm-gray backdrop, soft box lighting, sharp detail",
                "clutter, text, watermark, harsh flash, distorted geometry",
            ),
            (
                "Quiet landscape",
                "quiet coastal landscape after rain, overcast light, film still, natural color",
                "people, text, watermark, oversaturated, fisheye",
            ),
            (
                "Ink illustration",
                "black ink illustration on warm paper, confident linework, limited crosshatching",
                "photo, color, watermark, messy scribble",
            ),
        ]
        now = utcnow()
        with transaction() as conn:
            conn.executemany(
                "INSERT INTO prompt_templates (name, prompt, negative_prompt, created_at) VALUES (?, ?, ?, ?)",
                [(name, prompt, negative, now) for name, prompt, negative in samples],
            )
    set_setting("_templates_seeded", True)


def get_setting(key: str):
    row = _one("SELECT value FROM settings WHERE key = ?", (key,))
    if row is None:
        return None
    return json.loads(row["value"])


def set_setting(key: str, value) -> None:
    payload = json.dumps(value)
    with transaction() as conn:
        conn.execute(
            """
            INSERT INTO settings (key, value) VALUES (?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
            """,
            (key, payload),
        )


def all_settings() -> dict:
    merged = dict(config.DEFAULTS)
    merged.update(config.file_settings())
    for row in _rows("SELECT key, value FROM settings"):
        if row["key"].startswith("_"):
            continue
        if row["key"] in config.DEFAULTS:
            merged[row["key"]] = json.loads(row["value"])
    return merged


def update_settings(changes: dict) -> dict:
    for key, value in changes.items():
        if key in config.DEFAULTS:
            set_setting(key, value)
    return all_settings()


def insert_job(job_id: str, params: dict) -> dict:
    now = utcnow()
    with transaction() as conn:
        conn.execute(
            """
            INSERT INTO jobs (id, status, progress, stage, params_json, created_at)
            VALUES (?, 'queued', 0, 'queued', ?, ?)
            """,
            (job_id, json.dumps(params), now),
        )
    job = get_job(job_id)
    assert job is not None
    return job


def update_job(job_id: str, **fields) -> None:
    if not fields:
        return
    columns = []
    values: list = []
    for key, value in fields.items():
        columns.append(f"{key} = ?")
        values.append(value)
    values.append(job_id)
    with transaction() as conn:
        conn.execute(f"UPDATE jobs SET {', '.join(columns)} WHERE id = ?", values)


def get_job(job_id: str) -> dict | None:
    row = _one("SELECT * FROM jobs WHERE id = ?", (job_id,))
    if row is None:
        return None
    row["params"] = json.loads(row.pop("params_json"))
    return row


def list_jobs(limit: int, offset: int) -> tuple[list[dict], int]:
    total = _one("SELECT COUNT(*) AS n FROM jobs")
    rows = _rows(
        "SELECT * FROM jobs ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
        (limit, offset),
    )
    for row in rows:
        row["params"] = json.loads(row.pop("params_json"))
    return rows, int(total["n"] if total else 0)


def fail_unfinished(message: str) -> None:
    now = utcnow()
    with transaction() as conn:
        conn.execute(
            """
            UPDATE jobs
            SET status = 'failed', error = ?, error_code = 'interrupted',
                stage = 'failed', finished_at = COALESCE(finished_at, ?)
            WHERE status IN ('queued', 'running')
            """,
            (message, now),
        )


def queue_position(job_id: str) -> int:
    job = get_job(job_id)
    if job is None or job["status"] != "queued":
        return 0
    row = _one(
        """
        SELECT COUNT(*) AS n FROM jobs
        WHERE status = 'queued' AND created_at < ?
        """,
        (job["created_at"],),
    )
    ahead = int(row["n"] if row else 0)
    running = _one("SELECT COUNT(*) AS n FROM jobs WHERE status = 'running'")
    return ahead + int(running["n"] if running else 0) + 1


def insert_image(record: dict) -> dict:
    with transaction() as conn:
        cur = conn.execute(
            """
            INSERT INTO images (
                job_id, prompt, negative_prompt, model, width, height, steps, cfg, seed,
                filename, format, mode, dry_run, metadata_json, created_at, duration_ms
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'png', ?, ?, ?, ?, ?)
            """,
            (
                record["job_id"],
                record["prompt"],
                record["negative_prompt"],
                record["model"],
                record["width"],
                record["height"],
                record["steps"],
                record["cfg"],
                record["seed"],
                record["filename"],
                record["mode"],
                1 if record["dry_run"] else 0,
                json.dumps(record["metadata"]),
                record["created_at"],
                record.get("duration_ms"),
            ),
        )
        image_id = int(cur.lastrowid)
    found = get_image(image_id)
    assert found is not None
    return found


def images_for_job(job_id: str) -> list[dict]:
    rows = _rows("SELECT * FROM images WHERE job_id = ? ORDER BY id", (job_id,))
    for row in rows:
        row["dry_run"] = bool(row["dry_run"])
        row["metadata"] = json.loads(row.pop("metadata_json"))
    return rows


def get_image(image_id: int) -> dict | None:
    row = _one("SELECT * FROM images WHERE id = ?", (image_id,))
    if row is None:
        return None
    row["dry_run"] = bool(row["dry_run"])
    row["metadata"] = json.loads(row.pop("metadata_json"))
    return row


def delete_image(image_id: int) -> dict | None:
    row = get_image(image_id)
    if row is None:
        return None
    with transaction() as conn:
        conn.execute("DELETE FROM images WHERE id = ?", (image_id,))
    return row


def list_images(q: str, model: str, limit: int, offset: int) -> tuple[list[dict], int]:
    like = f"%{_escape_like(q)}%" if q else ""
    where = []
    params: list = []
    if q:
        where.append(
            "(prompt LIKE ? ESCAPE '\\' OR negative_prompt LIKE ? ESCAPE '\\' "
            "OR model LIKE ? ESCAPE '\\' OR CAST(seed AS TEXT) LIKE ? ESCAPE '\\')"
        )
        params.extend([like, like, like, like])
    if model:
        where.append("model = ?")
        params.append(model)
    clause = f"WHERE {' AND '.join(where)}" if where else ""
    total = _one(f"SELECT COUNT(*) AS n FROM images {clause}", tuple(params))
    rows = _rows(
        f"SELECT * FROM images {clause} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
        tuple(params + [limit, offset]),
    )
    for row in rows:
        row["dry_run"] = bool(row["dry_run"])
        row["metadata"] = json.loads(row.pop("metadata_json"))
    return rows, int(total["n"] if total else 0)


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def list_templates() -> list[dict]:
    return _rows("SELECT * FROM prompt_templates ORDER BY name COLLATE NOCASE, id")


def insert_template(name: str, prompt: str, negative_prompt: str) -> dict:
    with transaction() as conn:
        cur = conn.execute(
            "INSERT INTO prompt_templates (name, prompt, negative_prompt, created_at) VALUES (?, ?, ?, ?)",
            (name, prompt, negative_prompt, utcnow()),
        )
        template_id = int(cur.lastrowid)
    row = _one("SELECT * FROM prompt_templates WHERE id = ?", (template_id,))
    assert row is not None
    return row


def delete_template(template_id: int) -> bool:
    with transaction() as conn:
        cur = conn.execute("DELETE FROM prompt_templates WHERE id = ?", (template_id,))
        return cur.rowcount > 0


def list_favorites() -> list[dict]:
    return _rows("SELECT * FROM favorite_prompts ORDER BY created_at DESC, id DESC")


def insert_favorite(title: str, prompt: str, negative_prompt: str) -> dict:
    with transaction() as conn:
        cur = conn.execute(
            "INSERT INTO favorite_prompts (title, prompt, negative_prompt, created_at) VALUES (?, ?, ?, ?)",
            (title, prompt, negative_prompt, utcnow()),
        )
        favorite_id = int(cur.lastrowid)
    row = _one("SELECT * FROM favorite_prompts WHERE id = ?", (favorite_id,))
    assert row is not None
    return row


def delete_favorite(favorite_id: int) -> bool:
    with transaction() as conn:
        cur = conn.execute("DELETE FROM favorite_prompts WHERE id = ?", (favorite_id,))
        return cur.rowcount > 0


def insert_upload(filename: str, original_name: str, mime: str) -> dict:
    with transaction() as conn:
        cur = conn.execute(
            "INSERT INTO uploads (filename, original_name, mime, created_at) VALUES (?, ?, ?, ?)",
            (filename, original_name, mime, utcnow()),
        )
        upload_id = int(cur.lastrowid)
    row = get_upload(upload_id)
    assert row is not None
    return row


def get_upload(upload_id: int) -> dict | None:
    return _one("SELECT * FROM uploads WHERE id = ?", (upload_id,))


def delete_upload(upload_id: int) -> dict | None:
    row = get_upload(upload_id)
    if row is None:
        return None
    with transaction() as conn:
        conn.execute("DELETE FROM uploads WHERE id = ?", (upload_id,))
    return row
