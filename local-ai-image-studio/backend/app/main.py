"""Local API for Local AI Image Studio.

Uvicorn binds to 127.0.0.1 unless STUDIO_HOST is set. That loopback bind is
what keeps the open CORS policy inside the machine: the Electron window and
the Vite dev server both call this process, and nothing here talks to a
cloud image API.
"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import config
from .api import router
from .jobs import service
from .version import VERSION

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await service.start()
    try:
        yield
    finally:
        await service.stop()


app = FastAPI(title="Local AI Image Studio", version=VERSION, lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(router)


def main() -> None:
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=config.api_host(),
        port=config.api_port(),
        reload=False,
    )


if __name__ == "__main__":
    main()
