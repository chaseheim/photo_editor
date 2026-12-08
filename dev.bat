@echo off
rem Dev mode: FastAPI with auto-reload on :8000 and Vite with hot reload on :5173.
rem Opens two windows. Browse to http://localhost:5173
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" call setup.bat || exit /b 1
if not exist "frontend\node_modules" call setup.bat || exit /b 1

start "Photo Editor - backend" cmd /k ".venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload --reload-dir backend"
start "Photo Editor - frontend" cmd /k "cd frontend && npm run dev"

echo Dev servers starting in two new windows.
echo Open http://localhost:5173 (close those windows to stop).
