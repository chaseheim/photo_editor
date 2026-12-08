"""FastAPI application: health check plus the built Vite front end."""

from __future__ import annotations

import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import __version__

# frontend/dist is produced by `npm run build` in the frontend folder.
# Override with the FRONTEND_DIST environment variable if needed.
DEFAULT_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
FRONTEND_DIST = Path(os.environ.get("FRONTEND_DIST", DEFAULT_DIST))

app = FastAPI(title="Photo Editor", version=__version__)


@app.get("/healthz", tags=["system"])
def healthz() -> dict[str, str]:
    """Liveness check used by the front end and by scripts."""
    return {"status": "ok", "version": __version__}


# API routes for photo features will live under /api (not added yet).


def _mount_frontend(dist: Path) -> None:
    index = dist / "index.html"
    if not index.is_file():
        @app.get("/", include_in_schema=False)
        def frontend_missing() -> dict[str, str]:
            return {
                "detail": "Front end not built. Run `npm run build` in the "
                "frontend folder, or use dev mode (http://localhost:5173)."
            }
        return

    assets = dist / "assets"
    if assets.is_dir():
        app.mount("/assets", StaticFiles(directory=assets), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str) -> FileResponse:
        if path.startswith("api/"):
            raise HTTPException(status_code=404)
        candidate = (dist / path).resolve()
        # Serve real files (favicon etc.) but never anything outside dist.
        if path and candidate.is_file() and candidate.is_relative_to(dist.resolve()):
            return FileResponse(candidate)
        return FileResponse(index)


_mount_frontend(FRONTEND_DIST)
