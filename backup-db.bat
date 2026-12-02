@echo off
setlocal EnableExtensions
cd /d "%~dp0"

if not exist "backend\mr_clipper_auth.db" (
  echo [Mr Clipper] No database found at backend\mr_clipper_auth.db
  exit /b 1
)

if not exist "backups" mkdir "backups"

for /f "usebackq delims=" %%T in (`powershell -NoProfile -Command "Get-Date -Format yyyyMMdd_HHmmss"`) do set "STAMP=%%T"
set "DEST=backups\mr_clipper_auth_%STAMP%.db"

copy /y "backend\mr_clipper_auth.db" "%DEST%" >nul
if errorlevel 1 (
  echo [Mr Clipper] Backup failed.
  exit /b 1
)

echo [Mr Clipper] Database backed up to %DEST%
