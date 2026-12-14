import os
from pathlib import Path

import pytest

STUDIO_ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("STUDIO_ROOT", str(STUDIO_ROOT))
    monkeypatch.setenv("STUDIO_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("STUDIO_OUTPUT_DIR", str(tmp_path / "outputs"))
    # Import after env is set. Paths are read per call, but a leftover
    # connection from another test would still point at the previous file.
    from app import db
    from app.jobs import service
    from app.main import app
    from fastapi.testclient import TestClient

    db.reset()
    service.reset()
    with TestClient(app) as test_client:
        yield test_client
    db.reset()
    service.reset()


@pytest.fixture()
def dry_run(client):
    response = client.put("/settings", json={"dry_run": True})
    assert response.status_code == 200
    os.environ["STUDIO_TEST_DRY_RUN"] = "1"
    return client
