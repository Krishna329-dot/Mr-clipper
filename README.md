# Mr Clipper

Turn live GTA gameplay streams into 9:16 vertical clips with word-by-word pop-up captions and schedule them to YouTube and Instagram.

## Run on my laptop

Host Mr Clipper directly from your Windows laptop with one command (no VPS required).

### 1. Install dependencies

1. Install Node.js dependencies in the repo root:
   ```powershell
   npm install
   ```
2. Install Python backend dependencies (`fastapi`, `uvicorn`, `requests`, `cryptography`, plus your clipper venv dependencies).
3. Copy the environment templates and fill your values locally (never commit `.env` files):
   - Copy `.env.example` to `.env` (leave `VITE_API_URL=` empty for same-origin hosting).
   - Copy `backend\.env.example` to `backend\.env` and fill your local settings (`CLIPPER_DIR`, `MR_CLIPPER_PYTHON`, `APP_ENCRYPTION_KEY`, email provider keys, and Razorpay `rzp_test_` keys).

### 2. Start and stop

- **Local laptop server (`http://127.0.0.1:8000`):**
  ```powershell
  npm run server
  ```
- **Temporary public HTTPS link (via Cloudflare Quick Tunnel):**
  1. Install `cloudflared` once if not already installed:
     ```powershell
     winget install Cloudflare.cloudflared
     ```
  2. Set `COOKIE_SECURE=1` in `backend\.env`, then run:
     ```powershell
     npm run server:public
     ```
- **Stop everything:** Press `Ctrl+C` in the terminal. Both the FastAPI server and the Cloudflare tunnel stop immediately, and nothing stays exposed.
- **Database backup:** Run `npm run backup` (or `backup-db.bat`) to save a timestamped copy of `backend\mr_clipper_auth.db` inside `backups\`.

### Honest limits

- The Cloudflare Quick Tunnel `https://*.trycloudflare.com` URL changes every time you run `npm run server:public`.
- The website goes offline whenever your laptop sleeps, shuts down, or stops the server.
- This setup is intended for demo and testing (`rzp_test_` Razorpay keys only). A fixed custom domain, Razorpay payment webhooks, and a small VPS are the upgrade path for 24/7 production hosting.

## Deploy frontend on Vercel

- **Framework Preset:** `Vite`
- **Build Command:** `npm run build:web`
- **Output Directory:** `dist`
- `vercel.json` is included so `/login`, `/dashboard`, and `/plans` work on page reload.
- **Environment Variables on Vercel:**
  - **Demo UI preview only (no backend required):** set `VITE_DEMO=true` (OTP code in demo mode is `123456`).
  - **Live backend connection:** leave `VITE_DEMO` unset and set `VITE_API_URL=https://<your-backend-url>` (VPS or Cloudflare Tunnel). On your backend `.env`, set `ALLOWED_ORIGIN=https://<your-vercel-domain>`, `COOKIE_SECURE=1`, and `COOKIE_SAMESITE=none`.

### Rights and attribution

Use only footage you own or have explicit permission to record, clip, and share. Independent fan project — not affiliated with Rockstar Games, Take-Two Interactive, YouTube, Instagram, Meta, or Zernio.
