# Project Instructions

Browser-based photo editor. FastAPI backend serves a Vite + React front end.

## Technology
- Python 3.11+
- FastAPI, served by Uvicorn
- Pytest (with FastAPI's TestClient) for backend tests
- Vitest for front end unit tests
- React + TypeScript, built with Vite
- Node.js 20.19+ / 22.12+ and npm
- oxlint for front end linting
- Windows is the primary dev machine: scripts are `.bat` and must work from cmd and PowerShell

## Project Layout
- `backend/app/` holds the FastAPI app. `main.py` wires routes; feature logic goes in its own modules.
- `backend/tests/` holds pytest tests.
- `frontend/src/` holds the React app.
- All new API endpoints live under `/api/`. `/healthz` stays as the health check.
- `setup.bat`, `start.bat` and `dev.bat` are the supported ways to run the app. Keep them and the README in sync with any change to how it runs.

## Development Standards
- Use modular, maintainable code.
- Keep image processing logic separate from API routes and from the UI.
- Include unit tests for backend logic and endpoints.
- Use type hints in Python and strict TypeScript in the front end.
- Handle errors gracefully: return clear HTTP errors from the API and show friendly messages in the UI.
- Validate uploaded files (type and size) before processing them.
- Keep dependencies minimal, and explain why before adding a new one.

## Workflow
- Plan before implementing major features, and agree on the plan first.
- Implement one feature at a time.
- Run tests after making changes (`pytest` in `backend/`, `npm test`, `npm run build` and `npm run lint` in `frontend/`).
- Explain significant architectural decisions.
- Never commit changes without approval.
- Work on a feature branch and open a pull request for review; don't push to `main` directly.
