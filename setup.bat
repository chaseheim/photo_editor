@echo off
rem One-time setup: Python virtual environment + Node packages.
setlocal
cd /d "%~dp0"

where py >nul 2>nul && (set "PY=py -3") || (set "PY=python")

if not exist ".venv\Scripts\python.exe" (
    echo Creating Python virtual environment in .venv ...
    %PY% -m venv .venv || goto :error
)
echo Installing Python packages ...
".venv\Scripts\python.exe" -m pip install --upgrade pip >nul
".venv\Scripts\python.exe" -m pip install -r backend\requirements-dev.txt || goto :error

echo Installing front end packages ...
pushd frontend
call npm install || (popd & goto :error)
popd

echo.
echo Setup complete. Run start.bat to launch, or dev.bat for dev mode.
exit /b 0

:error
echo.
echo Setup failed. See the messages above.
exit /b 1
