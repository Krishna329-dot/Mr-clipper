@echo off
setlocal EnableExtensions
cd /d "%~dp0"

set "CF_EXE="
for /f "delims=" %%F in ('where cloudflared 2^>nul') do if not defined CF_EXE set "CF_EXE=%%F"
if not defined CF_EXE if exist "%LOCALAPPDATA%\cloudflared\cloudflared.exe" set "CF_EXE=%LOCALAPPDATA%\cloudflared\cloudflared.exe"
if not defined CF_EXE if exist "%ProgramFiles(x86)%\cloudflared\cloudflared.exe" set "CF_EXE=%ProgramFiles(x86)%\cloudflared\cloudflared.exe"
if not defined CF_EXE if exist "%ProgramFiles%\cloudflared\cloudflared.exe" set "CF_EXE=%ProgramFiles%\cloudflared\cloudflared.exe"

if not defined CF_EXE (
  echo.
  echo [Mr Clipper] ERROR: cloudflared is not installed or not in PATH.
  echo Install it with: winget install Cloudflare.cloudflared
  echo Then open a new terminal and run: npm run server:public
  echo.
  exit /b 1
)

set "ENV_COOKIE_SECURE=0"
if defined COOKIE_SECURE set "ENV_COOKIE_SECURE=%COOKIE_SECURE%"
if exist "backend\.env" (
  for /f "usebackq tokens=1,* delims==" %%A in ("backend\.env") do (
    if /i "%%~A"=="COOKIE_SECURE" set "ENV_COOKIE_SECURE=%%~B"
  )
)

if not "%ENV_COOKIE_SECURE%"=="1" (
  if /i not "%ENV_COOKIE_SECURE%"=="true" (
    echo [WARNING] COOKIE_SECURE is 0 while starting the public HTTPS tunnel.
    echo [WARNING] Set COOKIE_SECURE=1 in backend\.env for Secure cookies over HTTPS.
  )
)

set "PUBLIC_TUNNEL=1"
echo [Mr Clipper] Starting Cloudflare Quick Tunnel to http://127.0.0.1:8000 ...
"%CF_EXE%" tunnel --url http://127.0.0.1:8000
