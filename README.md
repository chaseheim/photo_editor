# Photo Editor

A browser-based photo editor. The backend is **FastAPI** served by **Uvicorn**; the front end is **React** built with **Vite** and served as static files by FastAPI.

This is the base scaffold only: a placeholder page and a `/healthz` endpoint. Photo features come next.

## Requirements

- Python 3.11 or newer (`py --version` or `python --version`)
- Node.js 20.19+ or 22.12+ (`node --version`)

## Quick start (Windows, cmd or PowerShell)

From the repository folder:

```bat
setup.bat    :: one time: creates .venv and installs Python + npm packages
start.bat    :: builds the front end and serves the app
```

Then open http://localhost:8000. Press `Ctrl+C` to stop.

In PowerShell, prefix the scripts with `.\` (for example `.\start.bat`).

`start.bat` runs setup automatically the first time if you skip it. To change the port: `set PORT=9000` (cmd) or `$env:PORT=9000` (PowerShell) before running it.

## Dev mode

```bat
dev.bat
```

This opens two windows:

| Window | What it runs | URL |
| --- | --- | --- |
| backend | Uvicorn with `--reload` (restarts on Python changes) | http://localhost:8000 |
| frontend | Vite dev server with hot reload | **http://localhost:5173** |

Use http://localhost:5173 while developing. Vite forwards `/api/*` and `/healthz` to the backend. Close both windows to stop.

## Manual commands

If you'd rather not use the scripts:

```bat
py -3 -m venv .venv
.venv\Scripts\python -m pip install -r backend\requirements-dev.txt
cd frontend && npm install && npm run build && cd ..
.venv\Scripts\python -m uvicorn app.main:app --app-dir backend --port 8000
```

## Tests

```bat
cd backend
..\.venv\Scripts\python -m pytest
```

## Layout

```
backend/
  app/main.py         FastAPI app: /healthz, serves frontend/dist
  tests/              pytest tests
  requirements*.txt
frontend/             Vite + React + TypeScript
  src/App.tsx         placeholder page (shows backend health)
setup.bat / start.bat / dev.bat
```

## Endpoints

| Path | Purpose |
| --- | --- |
| `GET /healthz` | Returns `{"status": "ok", "version": "..."}` |
| `GET /docs` | Interactive API docs (FastAPI) |
| `/api/*` | Reserved for photo features (none yet) |
| everything else | The front end |
