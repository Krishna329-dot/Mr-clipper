@echo off
setlocal EnableExtensions
cd /d "%~dp0backend"

set "PY_EXE="

if defined MR_CLIPPER_PYTHON (
  if exist "%MR_CLIPPER_PYTHON%" set "PY_EXE=%MR_CLIPPER_PYTHON%"
)

if not defined PY_EXE (
  if exist ".env" (
    for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
      if /i "%%~A"=="MR_CLIPPER_PYTHON" (
        if exist "%%~B" set "PY_EXE=%%~B"
      )
    )
  )
)

if not defined PY_EXE (
  if exist "..\.venv\Scripts\python.exe" set "PY_EXE=..\.venv\Scripts\python.exe"
)

if not defined PY_EXE (
  if exist "..\.venv-1\Scripts\python.exe" set "PY_EXE=..\.venv-1\Scripts\python.exe"
)

if not defined PY_EXE (
  set "PY_EXE=python"
)

echo [Mr Clipper] Starting FastAPI backend on http://127.0.0.1:8000 ...
"%PY_EXE%" -m uvicorn server:app --host 127.0.0.1 --port 8000 --proxy-headers --forwarded-allow-ips=127.0.0.1
