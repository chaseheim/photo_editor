# Photo Editor

A browser app that generates effect layers (edges, glitch, ASCII and more) from your photo. All image processing runs in the browser, so photos are never uploaded. The backend is **FastAPI** served by **Uvicorn**; the front end is **React** built with **Vite** and served as static files by FastAPI.

The effect framework is in place with one placeholder effect (Invert). Real effects come next.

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
cd ..\frontend
npm test          :: Vitest unit tests for the effect framework
npm run lint
npm run build
```

## Adding an effect

1. Create `frontend/src/effects/<name>.ts` exporting an `EffectDefinition`: an id, a name, a `category`, a list of settings (`range`, `toggle`, `select` or `color`, each with a default) and a `render(input, settings, ctx)` function that returns a new layer the same size as the input.
2. Add it to the `EFFECTS` list in `frontend/src/effects/registry.ts`.

The `category` is free text, such as `'Blur'`, `'Color'` or `'Stylistic'`. The Add effect menu groups effects by it (ignoring case) and uses it as the section header, so a new category needs no other change.

The effect's card in the Add effect menu, its layer controls, show/hide, opacity and blend mode, caching, preview and PNG export all come from the definition. For settings measured in pixels (blur radius, line width), multiply by `ctx.scale` (1 at full size) and never round the result, so every preview size matches the full-size export. In long loops, call `checkStop()` from `effects/ops/stop.ts` once per row so a stale render can be stopped partway (the shared helpers in `effects/ops/` already do). `npm test` checks every registered effect's definition automatically.

## Preview size

When a photo larger than 1024 px opens, the app asks how big the live preview should be: Fast (720 px), Standard (1024 px, the default), Detailed (2048 px), High (4096 px) or Full resolution. Each choice shows its memory cost and any warning, and sizes the browser can't draw are disabled. "Remember my choice" saves it, and User settings > Photo preview changes it later. The Change link under the viewer switches size for the open photo and keeps its layers. Above Standard, slider changes show a quick Standard-size draft first, then the chosen size once you stop. If you change something while a big render is still running, that render stops partway and the new one starts. This uses shared memory between the page and its worker, which needs the cross-origin isolation headers that both `start.bat` (FastAPI) and `dev.bat` (Vite) send. Where the page isn't isolated (for example opened over plain http from another computer), renders just finish as before. Exports are always full size.

## Layout

```
backend/
  app/main.py         FastAPI app: /healthz, serves frontend/dist
  tests/              pytest tests
  requirements*.txt
frontend/             Vite + React + TypeScript
  src/App.tsx         main page: left column (controls + layers), viewer, Add effect menu
  src/effects/        effect definitions, settings schema, registry
  src/engine/         Web Worker, render pipeline, preview scheduling, cache, blend modes
  src/image/          file checks, decoding, preview sizes, canvas limits, downloads
  src/state/          layer settings as plain data (for presets later)
  src/layout/         sidebar split sizing and saved layout
  src/components/     React UI
setup.bat / start.bat / dev.bat
```

## Endpoints

| Path | Purpose |
| --- | --- |
| `GET /healthz` | Returns `{"status": "ok", "version": "..."}` |
| `GET /docs` | Interactive API docs (FastAPI) |
| `/api/*` | Reserved for photo features (none yet) |
| everything else | The front end |
