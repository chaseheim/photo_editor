@echo off
rem Build the front end and serve everything from FastAPI at http://localhost:8000
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" call setup.bat || exit /b 1
if not exist "frontend\node_modules" call setup.bat || exit /b 1

if "%PORT%"=="" set "PORT=8000"
if "%HOST%"=="" set "HOST=127.0.0.1"

echo Building front end ...
pushd frontend
call npm run build || (popd & exit /b 1)
popd

echo.
echo Photo Editor running at http://localhost:%PORT%  (Ctrl+C to stop)
".venv\Scripts\python.exe" -m uvicorn app.main:app --app-dir backend --host %HOST% --port %PORT%
