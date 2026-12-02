"""FastAPI backend bridging the Mr Clipper React UI with GTA Auto Clipper scripts."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import os
import re
import subprocess
import sys
import threading
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any

import requests
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import auth_db  # noqa: E402

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DIST_DIR = PROJECT_ROOT / "dist"
DEFAULT_CLIPPER_DIR = PROJECT_ROOT if (PROJECT_ROOT / "clip.py").is_file() else (PROJECT_ROOT / "clipper")
CLIPPER_DIR = Path(os.environ.get("CLIPPER_DIR", "").strip() or DEFAULT_CLIPPER_DIR).resolve()
OUTPUT_DIR = Path(os.environ.get("CLIPPER_OUTPUT_DIR", "").strip() or (CLIPPER_DIR / "output")).resolve()
TEST_OUT_DIR = Path(os.environ.get("CLIPPER_TEST_OUT_DIR", "").strip() or (CLIPPER_DIR / "test_out")).resolve()
CLIPPER_PYTHON = os.environ.get("MR_CLIPPER_PYTHON", "").strip() or sys.executable

if CLIPPER_DIR.is_dir() and str(CLIPPER_DIR) not in sys.path:
    sys.path.insert(0, str(CLIPPER_DIR))

try:
    import find_streams as clipper_find_streams  # noqa: E402
except ImportError:
    clipper_find_streams = None

try:
    import zernio_publish as clipper_zernio  # noqa: E402
except ImportError:
    clipper_zernio = None

app = FastAPI(title="Mr Clipper API", version="1.0.0")

_allowed_origin_raw = os.environ.get("ALLOWED_ORIGIN", "").strip()
if _allowed_origin_raw:
    if _allowed_origin_raw == "*":
        app.add_middleware(
            CORSMiddleware,
            allow_origins=["*"],
            allow_credentials=False,
            allow_methods=["*"],
            allow_headers=["*"],
        )
    else:
        _origins = [o.strip() for o in _allowed_origin_raw.split(",") if o.strip()]
        app.add_middleware(
            CORSMiddleware,
            allow_origins=_origins,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
TEST_OUT_DIR.mkdir(parents=True, exist_ok=True)
AVATARS_DIR = Path(__file__).with_name("avatars")
AVATARS_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/media", StaticFiles(directory=str(OUTPUT_DIR)), name="media")
app.mount("/test-media", StaticFiles(directory=str(TEST_OUT_DIR)), name="test-media")
app.mount("/avatars", StaticFiles(directory=str(AVATARS_DIR)), name="avatars")

JOBS: dict[str, dict[str, Any]] = {}
JOBS_LOCK = threading.Lock()
ACTIVE_CLIP_JOB_ID: str | None = None
EXTRA_STREAMS_SCANNED = 0


def _cookie_secure_enabled() -> bool:
    return os.environ.get("COOKIE_SECURE", "0").strip().lower() in {"1", "true", "yes"}


def _cookie_samesite() -> str:
    val = os.environ.get("COOKIE_SAMESITE", "lax").strip().lower()
    if val not in {"lax", "strict", "none"}:
        return "lax"
    if val == "none" and not _cookie_secure_enabled():
        return "lax"
    return val


@app.on_event("startup")
def _startup_checks() -> None:
    if os.environ.get("DEV_PRINT_OTP", "0").strip() == "1":
        print("[STARTUP WARNING] DEV_PRINT_OTP=1 is enabled — OTP codes will print to server logs.", flush=True)
    if os.environ.get("PUBLIC_TUNNEL", "0").strip() == "1" and not _cookie_secure_enabled():
        print("[STARTUP WARNING] COOKIE_SECURE=0 while PUBLIC_TUNNEL is active — set COOKIE_SECURE=1 for HTTPS tunnel cookies.", flush=True)
    if os.environ.get("COOKIE_SAMESITE", "lax").strip().lower() == "none" and not _cookie_secure_enabled():
        print("[STARTUP WARNING] COOKIE_SAMESITE=none requires COOKIE_SECURE=1 — falling back to SameSite=lax.", flush=True)
    if _allowed_origin_raw == "*":
        print("[STARTUP WARNING] ALLOWED_ORIGIN=* allows any origin without credentials.", flush=True)
    if not auth_db.is_encryption_configured():
        print("[STARTUP WARNING] APP_ENCRYPTION_KEY is missing or invalid — storing user API keys is disabled.", flush=True)
    rzp_id = os.environ.get("RAZORPAY_KEY_ID", "").strip()
    if rzp_id.startswith("rzp_live_"):
        print("[STARTUP WARNING] RAZORPAY_KEY_ID starts with rzp_live_ — billing endpoints are disabled in demo/test mode.", flush=True)


class ClipJobRequest(BaseModel):
    url: str = Field(..., min_length=1)
    layout: str = "fill"
    moment_source: str = "chat"
    spoken_language: str = "auto"
    clip_len: int = 30
    lead_in: float = 6
    top: int = 2
    gameplay_confirmed: bool = False
    rights_confirmed: bool = False
    is_local_file: bool = False


class VetoRequest(BaseModel):
    reason: str = "Vetoed in dashboard review"


class ScheduleRequest(BaseModel):
    clip_id: str
    scheduled_for: str
    publish: bool = False


class SignupOtpRequest(BaseModel):
    name: str
    email: str
    password: str


class EmailOnlyRequest(BaseModel):
    email: str


class SignupVerifyRequest(BaseModel):
    email: str
    otp: str


class LoginRequest(BaseModel):
    email: str
    password: str
    remember: bool = False


class ForgotVerifyRequest(BaseModel):
    email: str
    otp: str
    new_password: str


class UserKeysRequest(BaseModel):
    youtube_api_key: str | None = None
    zernio_api_key: str | None = None
    youtube_account_id: str | None = None
    instagram_account_id: str | None = None


class ClipMetadataRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=100)
    youtube_description: str = Field(..., min_length=1)
    instagram_caption: str = Field(..., min_length=1)
    hashtags: list[str] = Field(default_factory=list)


def _set_session_cookie(response: JSONResponse, token: str, max_age: int, remember: bool) -> None:
    kwargs: dict[str, Any] = {
        "key": auth_db.COOKIE_NAME,
        "value": token,
        "httponly": True,
        "samesite": _cookie_samesite(),
        "secure": _cookie_secure_enabled(),
        "path": "/",
    }
    if remember:
        kwargs["max_age"] = max_age
    response.set_cookie(**kwargs)


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "local"


@app.post("/auth/signup/request-otp")
def auth_signup_request_otp(payload: SignupOtpRequest, request: Request):
    name = (payload.name or "").strip()
    if len(name) < 2:
        raise HTTPException(status_code=400, detail="Please enter your name.")
    if not auth_db.validate_email(payload.email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if len(payload.password or "") < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters.")
    if not auth_db.check_email_and_ip_rate_limit("signup_req", _client_ip(request), payload.email, max_ip=12, max_email=5):
        raise HTTPException(status_code=429, detail="Too many requests. Please try again in a minute.")

    status_code, body = auth_db.create_signup_otp(name, payload.email, payload.password)
    return JSONResponse(status_code=status_code, content=body)


@app.post("/auth/signup/resend")
def auth_signup_resend(payload: EmailOnlyRequest, request: Request):
    if not auth_db.validate_email(payload.email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if not auth_db.check_email_and_ip_rate_limit("signup_resend", _client_ip(request), payload.email, max_ip=12, max_email=5):
        raise HTTPException(status_code=429, detail="Too many resend requests. Please wait a minute.")
    status_code, body = auth_db.resend_signup_otp(payload.email)
    return JSONResponse(status_code=status_code, content=body)


@app.post("/auth/signup/verify")
def auth_signup_verify(payload: SignupVerifyRequest, request: Request):
    if not auth_db.validate_email(payload.email):
        raise HTTPException(status_code=400, detail="Invalid email address.")
    if not re.fullmatch(r"\d{6}", (payload.otp or "").strip()):
        raise HTTPException(status_code=400, detail="Enter the 6-digit verification code.")
    if not auth_db.check_email_and_ip_rate_limit("signup_verify", _client_ip(request), payload.email, max_ip=15, max_email=8):
        raise HTTPException(status_code=429, detail="Too many verification attempts. Please wait a minute.")

    status_code, body = auth_db.verify_signup_otp(payload.email, payload.otp)
    if status_code != 201:
        return JSONResponse(status_code=status_code, content=body)

    token, ttl = auth_db.create_session(body["user"]["id"], remember=False)
    response = JSONResponse(status_code=201, content=body)
    _set_session_cookie(response, token, ttl, remember=False)
    return response


@app.post("/auth/login")
def auth_login(payload: LoginRequest, request: Request):
    norm_email = auth_db.normalize_email(payload.email)
    ip = _client_ip(request)
    if not auth_db.check_email_and_ip_rate_limit("login", ip, norm_email, max_ip=15, max_email=8):
        raise HTTPException(status_code=429, detail="Too many login attempts. Please wait a minute.")

    user = auth_db.get_user_by_email(norm_email)
    if not user or not auth_db.verify_password(payload.password or "", user["password_hash"]):
        raise HTTPException(status_code=401, detail="Wrong email or password.")

    auth_db.reset_rate_limit(f"login:email:{norm_email}")
    token, ttl = auth_db.create_session(user["id"], remember=False)
    response = JSONResponse(
        status_code=200,
        content={"user": auth_db.public_user_dict(user)},
    )
    _set_session_cookie(response, token, ttl, remember=False)
    return response


@app.post("/auth/logout")
def auth_logout(request: Request):
    token = request.cookies.get(auth_db.COOKIE_NAME)
    auth_db.delete_session(token)
    response = JSONResponse(status_code=200, content={"ok": True})
    response.delete_cookie(auth_db.COOKIE_NAME, path="/", secure=_cookie_secure_enabled(), samesite=_cookie_samesite())
    return response


@app.get("/auth/me")
def auth_me(request: Request):
    token = request.cookies.get(auth_db.COOKIE_NAME)
    user = auth_db.get_session_user(token)
    if not user:
        raise HTTPException(status_code=401, detail="Not signed in.")
    return {"user": user}


@app.post("/auth/heartbeat")
def auth_heartbeat(request: Request):
    token = request.cookies.get(auth_db.COOKIE_NAME)
    user = auth_db.get_session_user(token)
    if not user:
        raise HTTPException(status_code=401, detail="Session expired. Please log in again.")
    return {"ok": True, "idle_timeout": auth_db.SESSION_IDLE_SECONDS}


class ProfileUpdateRequest(BaseModel):
    name: str
    handle: str = ""
    bio: str = ""


class AvatarUploadRequest(BaseModel):
    data_url: str


@app.put("/auth/profile")
def auth_update_profile(payload: ProfileUpdateRequest, request: Request):
    user = _require_user(request)
    clean_name = (payload.name or "").strip()
    if len(clean_name) < 2:
        raise HTTPException(status_code=400, detail="Display name must be at least 2 characters.")
    if len(clean_name) > 60:
        raise HTTPException(status_code=400, detail="Display name must be 60 characters or less.")
    clean_handle = (payload.handle or "").strip().lstrip("@")
    if clean_handle and not re.fullmatch(r"[A-Za-z0-9._-]{2,30}", clean_handle):
        raise HTTPException(
            status_code=400,
            detail="Handle may only contain 2-30 letters, numbers, dots, underscores, or hyphens.",
        )
    if len((payload.bio or "").strip()) > 240:
        raise HTTPException(status_code=400, detail="Bio must be 240 characters or less.")

    updated = auth_db.update_user_profile(user["id"], clean_name, clean_handle, payload.bio or "")
    return {"user": updated}


def _remove_existing_avatar(avatar_url: str) -> None:
    if not avatar_url or not avatar_url.startswith("/avatars/"):
        return
    fname = Path(avatar_url).name
    target = AVATARS_DIR / fname
    if target.is_file():
        try:
            target.unlink()
        except OSError:
            pass


@app.post("/auth/profile/avatar")
def auth_upload_avatar(payload: AvatarUploadRequest, request: Request):
    user = _require_user(request)
    match = re.match(
        r"^data:image/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$",
        (payload.data_url or "").strip(),
    )
    if not match:
        raise HTTPException(status_code=400, detail="Upload a PNG, JPG, or WEBP image.")
    ext = "jpg" if match.group(1) == "jpeg" else match.group(1)
    try:
        raw_bytes = base64.b64decode(match.group(2), validate=True)
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid image encoding.") from exc
    if len(raw_bytes) > 2 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Profile picture must be 2 MB or smaller.")

    _remove_existing_avatar(user.get("avatar_url", ""))
    filename = f"user_{user['id']}_{uuid.uuid4().hex[:8]}.{ext}"
    (AVATARS_DIR / filename).write_bytes(raw_bytes)
    updated = auth_db.update_user_avatar(user["id"], f"/avatars/{filename}")
    return {"user": updated}


@app.delete("/auth/profile/avatar")
def auth_delete_avatar(request: Request):
    user = _require_user(request)
    _remove_existing_avatar(user.get("avatar_url", ""))
    updated = auth_db.update_user_avatar(user["id"], "")
    return {"user": updated}


@app.post("/auth/forgot/request-otp")
def auth_forgot_request_otp(payload: EmailOnlyRequest, request: Request):
    if not auth_db.validate_email(payload.email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if not auth_db.check_email_and_ip_rate_limit("forgot_req", _client_ip(request), payload.email, max_ip=12, max_email=5):
        raise HTTPException(status_code=429, detail="Too many requests. Please wait a minute.")
    status_code, body = auth_db.create_forgot_otp(payload.email)
    return JSONResponse(status_code=status_code, content=body)


@app.post("/auth/forgot/resend")
def auth_forgot_resend(payload: EmailOnlyRequest, request: Request):
    if not auth_db.validate_email(payload.email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if not auth_db.check_email_and_ip_rate_limit("forgot_resend", _client_ip(request), payload.email, max_ip=12, max_email=5):
        raise HTTPException(status_code=429, detail="Too many resend requests. Please wait a minute.")
    status_code, body = auth_db.resend_forgot_otp(payload.email)
    return JSONResponse(status_code=status_code, content=body)


@app.post("/auth/forgot/verify")
def auth_forgot_verify(payload: ForgotVerifyRequest, request: Request):
    if not auth_db.validate_email(payload.email):
        raise HTTPException(status_code=400, detail="Invalid email address.")
    if not re.fullmatch(r"\d{6}", (payload.otp or "").strip()):
        raise HTTPException(status_code=400, detail="Enter the 6-digit verification code.")
    if len(payload.new_password or "") < 8:
        raise HTTPException(status_code=400, detail="New password must be at least 8 characters.")
    if not auth_db.check_email_and_ip_rate_limit("forgot_verify", _client_ip(request), payload.email, max_ip=15, max_email=8):
        raise HTTPException(status_code=429, detail="Too many verification attempts. Please wait a minute.")
    status_code, body = auth_db.verify_forgot_otp(payload.email, payload.otp, payload.new_password)
    return JSONResponse(status_code=status_code, content=body)


@app.get("/auth/google/start")
def auth_google_start():
    raise HTTPException(
        status_code=501,
        detail="Google sign-in is not configured on this server.",
    )


def _clip_date_label(clip_id: str, meta_path: Path) -> tuple[str, str]:
    match = re.search(r"gta-(\d{4})(\d{2})(\d{2})-", clip_id)
    if match:
        y, m, d = map(int, match.groups())
        dt_obj = datetime(y, m, d)
        return dt_obj.strftime("%Y-%m-%d"), dt_obj.strftime("%b %d")
    dt_obj = datetime.fromtimestamp(meta_path.stat().st_mtime)
    return dt_obj.strftime("%Y-%m-%d"), dt_obj.strftime("%b %d")


def _load_clip_record(meta_path: Path, base_url: str, is_test_dir: bool = False) -> dict[str, Any] | None:
    try:
        raw = json.loads(meta_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None

    clip_id = meta_path.stem
    mp4_name = raw.get("video") or f"{clip_id}.mp4"
    mp4_path = meta_path.with_name(mp4_name)
    bad_path = meta_path.with_suffix(".bad")
    vetoed = bad_path.is_file()
    veto_reason = bad_path.read_text(encoding="utf-8", errors="replace").strip() if vetoed else None

    media_prefix = "test-media" if is_test_dir else "media"
    video_url = f"/{media_prefix}/{mp4_name}" if mp4_path.is_file() else None
    is_test = bool(raw.get("test") or is_test_dir)

    return {
        "id": clip_id,
        "title": raw.get("title") or f"{raw.get('streamer', 'GTA')} — {clip_id}",
        "raw_title": raw.get("title") or "",
        "metadata_ready": bool(
            (raw.get("title") or "").strip()
            and (raw.get("youtube_description") or "").strip()
            and (raw.get("instagram_caption") or "").strip()
        ),
        "score": float(raw.get("score") or 0.0),
        "thumbnail": None,
        "approved": bool(raw.get("approved")) and not vetoed,
        "vetoed": vetoed,
        "veto_reason": veto_reason,
        "zernio_post_id": raw.get("zernio_post_id"),
        "zernio_status": raw.get("zernio_status"),
        "scheduled_for": raw.get("scheduled_for") or raw.get("post_at"),
        "test": is_test,
        "streamer": raw.get("streamer"),
        "credit": raw.get("credit"),
        "stream_title": raw.get("stream_title"),
        "source_url": raw.get("source_url"),
        "transcript": raw.get("transcript") or "",
        "spoken_language": raw.get("spoken_language") or "unknown",
        "caption_language": raw.get("caption_language") or "English",
        "framing": raw.get("framing") or "fill-9x16",
        "moment_source_used": raw.get("moment_source_used") or "chat",
        "chat_message_count": int(raw.get("chat_message_count") or 0),
        "reaction_chatters": int(raw.get("reaction_chatters") or 0),
        "youtube_description": raw.get("youtube_description") or "",
        "instagram_caption": raw.get("instagram_caption") or "",
        "hashtags": raw.get("hashtags") or [],
        "video_url": video_url,
    }


def _list_all_clips(base_url: str) -> list[dict[str, Any]]:
    records: list[tuple[float, dict[str, Any]]] = []
    for folder, is_test_dir in ((OUTPUT_DIR, False), (TEST_OUT_DIR, True)):
        if not folder.is_dir():
            continue
        for meta_path in folder.glob("*.json"):
            rec = _load_clip_record(meta_path, base_url, is_test_dir=is_test_dir)
            if rec is not None:
                records.append((meta_path.stat().st_mtime, rec))
    records.sort(key=lambda pair: pair[0], reverse=True)
    return [pair[1] for pair in records]


def _find_clip_meta_path(clip_id: str) -> tuple[Path, bool]:
    if "/" in clip_id or "\\" in clip_id or ".." in clip_id:
        raise HTTPException(status_code=400, detail="Invalid clip ID")
    out_meta = OUTPUT_DIR / f"{clip_id}.json"
    if out_meta.is_file():
        return out_meta, False
    test_meta = TEST_OUT_DIR / f"{clip_id}.json"
    if test_meta.is_file():
        return test_meta, True
    raise HTTPException(status_code=404, detail=f"Clip {clip_id} not found")


def _require_user(request: Request) -> dict[str, Any]:
    user = auth_db.get_session_user(request.cookies.get(auth_db.COOKIE_NAME))
    if not user:
        raise HTTPException(status_code=401, detail="Sign in required to manage API keys.")
    return user


def _resolve_effective_keys(request: Request) -> dict[str, str]:
    user = auth_db.get_session_user(request.cookies.get(auth_db.COOKIE_NAME))
    user_keys = auth_db.get_user_keys(user["id"]) if user else {}
    return {
        "youtube_api_key": (
            user_keys.get("youtube_api_key")
            or os.environ.get("YOUTUBE_API_KEY", "")
        ).strip(),
        "zernio_api_key": (
            user_keys.get("zernio_api_key")
            or os.environ.get("ZERNIO_API_KEY", "")
            or os.environ.get("PUBLISH_API_KEY", "")
        ).strip(),
        "youtube_account_id": (
            user_keys.get("youtube_account_id")
            or os.environ.get("ZERNIO_YOUTUBE_ACCOUNT_ID", "")
            or os.environ.get("PUBLISH_YOUTUBE_ACCOUNT_ID", "")
        ).strip(),
        "instagram_account_id": (
            user_keys.get("instagram_account_id")
            or os.environ.get("ZERNIO_INSTAGRAM_ACCOUNT_ID", "")
            or os.environ.get("PUBLISH_INSTAGRAM_ACCOUNT_ID", "")
        ).strip(),
    }


@app.get("/settings/keys")
def get_settings_keys(request: Request):
    user = _require_user(request)
    return auth_db.get_user_keys_status(user["id"])


@app.post("/settings/keys")
def save_settings_keys(payload: UserKeysRequest, request: Request):
    user = _require_user(request)
    try:
        return auth_db.upsert_user_keys(
            user["id"],
            youtube_api_key=payload.youtube_api_key,
            zernio_api_key=payload.zernio_api_key,
            youtube_account_id=payload.youtube_account_id,
            instagram_account_id=payload.instagram_account_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.delete("/settings/keys/{field}")
def delete_settings_key(field: str, request: Request):
    user = _require_user(request)
    try:
        return auth_db.clear_user_key(user["id"], field)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/health")
def health(request: Request):
    eff = _resolve_effective_keys(request)
    rzp_id, _ = _razorpay_creds()
    return {
        "ok": True,
        "clipper_configured": (CLIPPER_DIR / "clip.py").is_file(),
        "youtube_api_key_set": bool(eff["youtube_api_key"]),
        "zernio_api_key_set": bool(eff["zernio_api_key"]),
        "youtube_account_set": bool(eff["youtube_account_id"]),
        "instagram_account_set": bool(eff["instagram_account_id"]),
        "email_configured": auth_db.is_email_configured(),
        "encryption_configured": auth_db.is_encryption_configured(),
        "razorpay_mode": "test" if rzp_id.startswith("rzp_test_") else "disabled",
    }


@app.get("/stats")
def stats(request: Request):
    _require_user(request)
    clips = _list_all_clips(str(request.base_url))
    real_clips = [c for c in clips if not c["test"]]
    source_urls = {c["source_url"] for c in clips if c.get("source_url")}
    scheduled_count = sum(1 for c in real_clips if c.get("zernio_post_id"))
    approved_count = sum(1 for c in real_clips if c.get("approved"))
    scores = [c["score"] for c in real_clips if c["score"] > 0]
    avg_score = round(sum(scores) / len(scores), 2) if scores else 0.0
    max_score = max(scores) if scores else 0.0

    daily_map: dict[str, tuple[str, int]] = {}
    for folder in (OUTPUT_DIR, TEST_OUT_DIR):
        if not folder.is_dir():
            continue
        for meta_path in folder.glob("*.json"):
            sort_key, label = _clip_date_label(meta_path.stem, meta_path)
            prev_label, prev_count = daily_map.get(sort_key, (label, 0))
            daily_map[sort_key] = (prev_label, prev_count + 1)

    daily = [
        {"date": label, "count": count}
        for _, (label, count) in sorted(daily_map.items(), key=lambda kv: kv[0])
    ]

    return {
        "clips": len(real_clips),
        "streams_scanned": len(source_urls) + EXTRA_STREAMS_SCANNED,
        "scheduled": scheduled_count,
        "avg_score": avg_score,
        "deltas": {
            "clips": f"{approved_count} approved",
            "streams_scanned": f"{len(source_urls)} sources",
            "scheduled": f"{scheduled_count} queued",
            "avg_score": f"max {max_score:.1f}",
        },
        "daily": daily,
    }


@app.get("/streams")
def streams(request: Request, query: str = "GTA 6", limit: int = 25):
    global EXTRA_STREAMS_SCANNED
    _require_user(request)
    if clipper_find_streams is None:
        raise HTTPException(status_code=503, detail="CLIPPER_DIR is not configured on the backend.")
    eff = _resolve_effective_keys(request)
    api_key = eff["youtube_api_key"]
    if not api_key:
        raise HTTPException(
            status_code=400,
            detail=(
                "YOUTUBE_API_KEY is not configured. "
                "Add your YouTube Data API key in Settings -> API Keys, or paste a stream URL / local file path directly."
            ),
        )
    try:
        results = clipper_find_streams.find_streams(query, api_key, limit)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"YouTube search failed: {exc}") from exc
    EXTRA_STREAMS_SCANNED += len(results)
    return results


def _run_clip_subprocess(
    job_id: str,
    cmd: list[str],
    existing_files: set[str],
    base_url: str,
    extra_env: dict[str, str] | None = None,
):
    global ACTIVE_CLIP_JOB_ID
    env = os.environ.copy()
    env["PYTHONUNBUFFERED"] = "1"
    if extra_env:
        for k, v in extra_env.items():
            if v:
                env[k] = v

    def push_event(status: str, message: str, clips: list[dict[str, Any]] | None = None):
        with JOBS_LOCK:
            job = JOBS.get(job_id)
            if not job:
                return
            job["status"] = status
            job["events"].append(
                {
                    "status": status,
                    "message": message,
                    "clips": clips or [],
                }
            )

    try:
        proc = subprocess.Popen(
            cmd,
            cwd=str(CLIPPER_DIR),
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=env,
        )
        with JOBS_LOCK:
            JOBS[job_id]["proc"] = proc

        push_event("running", f"Started: {' '.join(cmd[1:])}")
        assert proc.stdout is not None
        for raw_line in proc.stdout:
            line = raw_line.strip()
            if not line:
                continue
            new_clips = []
            current_jsons = {p.stem for p in OUTPUT_DIR.glob("*.json")} | {p.stem for p in TEST_OUT_DIR.glob("*.json")}
            added = current_jsons - existing_files
            if added:
                existing_files.update(added)
                for cid in sorted(added):
                    try:
                        mp, is_t = _find_clip_meta_path(cid)
                        rec = _load_clip_record(mp, base_url, is_test_dir=is_t)
                        if rec:
                            new_clips.append(rec)
                    except HTTPException:
                        pass
            push_event("running", line, new_clips)

        rc = proc.wait()
        with JOBS_LOCK:
            was_stopped = JOBS[job_id].get("stop_requested", False)
        if was_stopped:
            push_event("stopped", "Capture stopped by user.")
        elif rc == 0:
            push_event("completed", "Clip job finished.")
        else:
            push_event("error", f"clip.py exited with code {rc}.")
    finally:
        with JOBS_LOCK:
            if ACTIVE_CLIP_JOB_ID == job_id:
                ACTIVE_CLIP_JOB_ID = None


@app.post("/jobs/clip")
def start_clip_job(payload: ClipJobRequest, request: Request):
    global ACTIVE_CLIP_JOB_ID
    _require_user(request)
    if not (CLIPPER_DIR / "clip.py").is_file():
        raise HTTPException(status_code=503, detail="CLIPPER_DIR is not configured on the backend.")
    if not payload.gameplay_confirmed or not payload.rights_confirmed:
        raise HTTPException(
            status_code=400,
            detail="Both gameplay inspection and footage permission checkboxes must be confirmed.",
        )

    target = payload.url.strip()
    is_local = payload.is_local_file or (not target.startswith(("http://", "https://")) and Path(target).exists())

    cmd = [CLIPPER_PYTHON, "clip.py"]
    if is_local:
        cmd.extend(["--file", target, "--test"])
    else:
        cmd.append(target)
        if payload.gameplay_confirmed:
            cmd.append("--gameplay-confirmed")

    layout = payload.layout if payload.layout in {"fill", "fit"} else "fill"
    moment_source = payload.moment_source if payload.moment_source in {"chat", "combined", "audio"} else "chat"
    spoken_language = payload.spoken_language if payload.spoken_language in {"auto", "en", "hi"} else "auto"

    cmd.extend([
        "--layout", layout,
        "--moment-source", moment_source,
        "--spoken-language", spoken_language,
        "--clip-len", str(max(5, min(60, int(payload.clip_len)))),
        "--lead-in", str(max(0, min(15, float(payload.lead_in)))),
        "--top", str(max(1, min(5, int(payload.top)))),
        "--output-dir", str(TEST_OUT_DIR if is_local else OUTPUT_DIR),
    ])

    job_id = f"job-{uuid.uuid4().hex[:8]}"
    existing = {p.stem for p in OUTPUT_DIR.glob("*.json")} | {p.stem for p in TEST_OUT_DIR.glob("*.json")}
    with JOBS_LOCK:
        if ACTIVE_CLIP_JOB_ID and JOBS.get(ACTIVE_CLIP_JOB_ID, {}).get("status") in {"starting", "running"}:
            raise HTTPException(
                status_code=409,
                detail=f"Clipper is busy: job {ACTIVE_CLIP_JOB_ID} is already running. Stop it or wait for it to finish.",
            )
        ACTIVE_CLIP_JOB_ID = job_id
        JOBS[job_id] = {
            "status": "starting",
            "events": [],
            "proc": None,
            "stop_requested": False,
        }

    eff = _resolve_effective_keys(request)
    extra_env = {"YOUTUBE_API_KEY": eff["youtube_api_key"]} if eff["youtube_api_key"] else {}

    thread = threading.Thread(
        target=_run_clip_subprocess,
        args=(job_id, cmd, existing, str(request.base_url), extra_env),
        daemon=True,
    )
    thread.start()
    return {"job_id": job_id}


@app.post("/jobs/{job_id}/stop")
def stop_clip_job(job_id: str, request: Request):
    _require_user(request)
    with JOBS_LOCK:
        job = JOBS.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")
        job["stop_requested"] = True
        proc = job.get("proc")
    if proc and proc.poll() is None:
        proc.terminate()
    return {"status": "stopping", "job_id": job_id}


@app.get("/jobs/{job_id}/events")
async def stream_job_events(job_id: str, request: Request):
    _require_user(request)
    if job_id not in JOBS:
        raise HTTPException(status_code=404, detail="Job not found")

    async def event_generator():
        sent = 0
        while True:
            with JOBS_LOCK:
                job = JOBS.get(job_id)
                if not job:
                    break
                events = job["events"][sent:]
                status = job["status"]
            for ev in events:
                sent += 1
                yield f"data: {json.dumps(ev, ensure_ascii=False)}\n\n"
            if status in {"completed", "stopped", "error"} and sent >= len(JOBS[job_id]["events"]):
                break
            await asyncio.sleep(0.4)

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@app.get("/clips")
def list_clips(request: Request):
    _require_user(request)
    return _list_all_clips(str(request.base_url))


@app.get("/clips/{clip_id}")
def get_clip(clip_id: str, request: Request):
    _require_user(request)
    meta_path, is_test_dir = _find_clip_meta_path(clip_id)
    rec = _load_clip_record(meta_path, str(request.base_url), is_test_dir=is_test_dir)
    if rec is None:
        raise HTTPException(status_code=500, detail="Could not read clip metadata")
    return rec


@app.post("/clips/{clip_id}/approve")
def approve_clip(clip_id: str, request: Request):
    _require_user(request)
    meta_path, is_test_dir = _find_clip_meta_path(clip_id)
    if is_test_dir:
        raise HTTPException(status_code=400, detail="Test clips cannot be approved for publishing")
    raw = json.loads(meta_path.read_text(encoding="utf-8"))
    raw["approved"] = True
    meta_path.write_text(json.dumps(raw, indent=2, ensure_ascii=False), encoding="utf-8")
    bad_path = meta_path.with_suffix(".bad")
    if bad_path.is_file():
        bad_path.unlink()
    return _load_clip_record(meta_path, str(request.base_url), is_test_dir=False)


@app.post("/clips/{clip_id}/veto")
def veto_clip(clip_id: str, body: VetoRequest, request: Request):
    _require_user(request)
    meta_path, is_test_dir = _find_clip_meta_path(clip_id)
    raw = json.loads(meta_path.read_text(encoding="utf-8"))
    raw["approved"] = False
    meta_path.write_text(json.dumps(raw, indent=2, ensure_ascii=False), encoding="utf-8")
    bad_path = meta_path.with_suffix(".bad")
    bad_path.write_text((body.reason or "Vetoed").strip() + "\n", encoding="utf-8")
    return _load_clip_record(meta_path, str(request.base_url), is_test_dir=is_test_dir)


@app.put("/clips/{clip_id}/metadata")
def update_clip_metadata(clip_id: str, body: ClipMetadataRequest, request: Request):
    _require_user(request)
    meta_path, is_test_dir = _find_clip_meta_path(clip_id)
    raw = json.loads(meta_path.read_text(encoding="utf-8"))
    title = body.title.strip()[:100]
    yt_desc = body.youtube_description.strip()
    ig_cap = body.instagram_caption.strip()
    if not title or not yt_desc or not ig_cap:
        raise HTTPException(
            status_code=400,
            detail="Title, YouTube description, and Instagram caption are all required.",
        )
    tags = [t.strip().lstrip("#") for t in body.hashtags if t.strip().lstrip("#")]
    raw["title"] = title
    raw["youtube_description"] = yt_desc
    raw["instagram_caption"] = ig_cap
    raw["hashtags"] = tags
    meta_path.write_text(json.dumps(raw, indent=2, ensure_ascii=False), encoding="utf-8")
    return _load_clip_record(meta_path, str(request.base_url), is_test_dir=is_test_dir)


@app.post("/clips/{clip_id}/auto-metadata")
def auto_draft_clip_metadata(clip_id: str, request: Request):
    _require_user(request)
    meta_path, is_test_dir = _find_clip_meta_path(clip_id)
    raw = json.loads(meta_path.read_text(encoding="utf-8"))
    streamer = (raw.get("credit") or raw.get("streamer") or "GTA Gameplay").strip()
    stream_title = (raw.get("stream_title") or "GTA Gameplay Highlight").strip()
    source_url = (raw.get("source_url") or "").strip()
    transcript = " ".join((raw.get("transcript") or "").split())

    snippet = transcript[:62].rstrip(" ,.;:")
    if snippet:
        title = f"{streamer}: {snippet}"[:97]
        if len(transcript) > 62:
            title = title.rstrip() + "..."
    else:
        title = f"{streamer} — {stream_title}"[:100]

    streamer_tag = re.sub(r"[^A-Za-z0-9]", "", streamer)
    tags = ["GTA6", "GTA", "Gaming", "Shorts"]
    if streamer_tag and streamer_tag not in tags:
        tags.insert(2, streamer_tag)

    yt_lines = [f"Clipped from {streamer}: {stream_title}"]
    if transcript:
        yt_lines.append(f'"{transcript[:200]}"')
    if source_url:
        yt_lines.append(f"Original stream: {source_url}")
    yt_lines.append(f"Credit: {streamer}")
    yt_lines.append(" ".join(f"#{t}" for t in tags))
    yt_desc = "\n\n".join(yt_lines)

    ig_lines = [snippet or stream_title]
    ig_lines.append(f"Credit: {streamer}")
    ig_lines.append(" ".join(f"#{t}" for t in tags))
    ig_cap = "\n\n".join(ig_lines)

    raw["title"] = title[:100]
    raw["youtube_description"] = yt_desc
    raw["instagram_caption"] = ig_cap
    raw["hashtags"] = tags
    meta_path.write_text(json.dumps(raw, indent=2, ensure_ascii=False), encoding="utf-8")
    return _load_clip_record(meta_path, str(request.base_url), is_test_dir=is_test_dir)


@app.post("/schedule")
def schedule_clip(payload: ScheduleRequest, request: Request):
    _require_user(request)
    if clipper_zernio is None:
        raise HTTPException(status_code=503, detail="CLIPPER_DIR is not configured on the backend.")
    meta_path, is_test_dir = _find_clip_meta_path(payload.clip_id)
    video_path = meta_path.with_suffix(".mp4")
    if is_test_dir or not video_path.is_file():
        raise HTTPException(status_code=400, detail="Missing or test clip cannot be scheduled")

    try:
        metadata = clipper_zernio.load_metadata(meta_path)
        schedule_time = clipper_zernio.scheduled_local_time(payload.scheduled_for)
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if metadata.get("zernio_post_id"):
        raise HTTPException(
            status_code=409,
            detail=f"Clip already has Zernio post ID {metadata['zernio_post_id']}",
        )

    eff = _resolve_effective_keys(request)
    accounts = []
    if eff["youtube_account_id"]:
        accounts.append(("youtube", eff["youtube_account_id"]))
    if eff["instagram_account_id"]:
        accounts.append(("instagram", eff["instagram_account_id"]))

    if not payload.publish:
        dests = ", ".join(p for p, _ in accounts) or "YouTube + Instagram (account IDs not configured)"
        return {
            "dry_run": True,
            "clip_id": payload.clip_id,
            "scheduled_for": schedule_time,
            "status": "dry-run-ok",
            "message": f"Dry-run OK: {payload.clip_id} -> {dests} at {schedule_time}",
        }

    if not metadata.get("approved"):
        raise HTTPException(status_code=400, detail="Clip metadata must be approved before publishing")

    api_key = eff["zernio_api_key"]
    if not api_key:
        raise HTTPException(
            status_code=400,
            detail="Add your Zernio API key in Settings -> API Keys before publishing.",
        )
    if not accounts:
        raise HTTPException(
            status_code=400,
            detail="Add your Zernio YouTube and/or Instagram Account ID in Settings -> API Keys.",
        )

    try:
        post = clipper_zernio.upload_and_schedule(
            video_path, meta_path, metadata, accounts, schedule_time, api_key
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Zernio publish failed: {exc}") from exc

    return {
        "dry_run": False,
        "clip_id": payload.clip_id,
        "scheduled_for": post.get("scheduledFor") or schedule_time,
        "zernio_post_id": post.get("_id"),
        "status": post.get("status", "accepted"),
        "message": f"Scheduled via Zernio ({post.get('_id')})",
    }


SUBSCRIPTION_PLANS = {
    "free": {
        "id": "free",
        "name": "Starter",
        "price_inr": 0,
        "amount_paise": 0,
        "interval": "forever",
        "duration_days": 0,
        "description": "Free MIT clipper tools, single stream capture, and manual review.",
        "features": [
            "Live YouTube stream search",
            "9:16 player tracking & pop-up captions",
            "Clip review & dry-run scheduler",
        ],
    },
    "pro_monthly": {
        "id": "pro_monthly",
        "name": "Pro Monthly",
        "price_inr": 149,
        "amount_paise": 14900,
        "interval": "month",
        "duration_days": 30,
        "badge": "Most Popular",
        "description": "Full creator workflow presets, multi-stream queues, and priority scheduling.",
        "features": [
            "Everything in Starter",
            "Multi-stream runner templates & presets",
            "Unattended scheduling & team checker rules",
            "Priority batch metadata & caption tuning",
        ],
    },
    "pro_yearly": {
        "id": "pro_yearly",
        "name": "Pro Yearly",
        "price_inr": 1199,
        "amount_paise": 119900,
        "interval": "year",
        "duration_days": 365,
        "badge": "Save 33%",
        "description": "Annual Pro access for high-volume GTA Shorts & Reels channels.",
        "features": [
            "Everything in Pro Monthly",
            "12 months access (save ₹589/yr)",
            "Multi-channel queue pacing presets",
            "Priority support & workflow updates",
        ],
    },
}


class CreateOrderRequest(BaseModel):
    plan_id: str


class VerifyPaymentRequest(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


def _razorpay_creds() -> tuple[str, str]:
    key_id = os.environ.get("RAZORPAY_KEY_ID", "").strip()
    key_secret = os.environ.get("RAZORPAY_KEY_SECRET", "").strip()
    if key_id.startswith("rzp_live_"):
        print("[BILLING BLOCKED] Refusing live Razorpay key (rzp_live_*). Only rzp_test_* keys are permitted.", flush=True)
        return "", ""
    if key_id and not key_id.startswith("rzp_test_"):
        print("[BILLING BLOCKED] Razorpay key must start with rzp_test_ in demo/test mode.", flush=True)
        return "", ""
    return key_id, key_secret


@app.get("/billing/plans")
def billing_plans():
    raw_id = os.environ.get("RAZORPAY_KEY_ID", "").strip()
    key_id, key_secret = _razorpay_creds()
    enabled = bool(key_id and key_secret)
    mode = "blocked-live" if raw_id.startswith("rzp_live_") else ("test" if enabled else "disabled")
    return {
        "enabled": enabled,
        "mode": mode,
        "currency": "INR",
        "plans": list(SUBSCRIPTION_PLANS.values()),
    }


@app.get("/billing/status")
def billing_status(request: Request):
    user = _require_user(request)
    raw_id = os.environ.get("RAZORPAY_KEY_ID", "").strip()
    key_id, key_secret = _razorpay_creds()
    enabled = bool(key_id and key_secret)
    mode = "blocked-live" if raw_id.startswith("rzp_live_") else ("test" if enabled else "disabled")
    return {
        "enabled": enabled,
        "mode": mode,
        "subscription": auth_db.get_user_subscription(user["id"]),
        "orders": auth_db.list_user_orders(user["id"]),
    }


@app.post("/billing/create-order")
def billing_create_order(payload: CreateOrderRequest, request: Request):
    user = _require_user(request)
    if os.environ.get("RAZORPAY_KEY_ID", "").strip().startswith("rzp_live_"):
        raise HTTPException(status_code=503, detail="Live Razorpay keys (rzp_live_) are disabled in demo/test mode.")
    plan = SUBSCRIPTION_PLANS.get(payload.plan_id)
    if not plan or plan["amount_paise"] <= 0:
        raise HTTPException(status_code=400, detail="Select a paid Pro subscription plan.")

    key_id, key_secret = _razorpay_creds()
    if not key_id or not key_secret:
        raise HTTPException(
            status_code=503,
            detail="Razorpay test checkout is not configured on the backend.",
        )

    receipt = f"mc_{user['id']}_{uuid.uuid4().hex[:10]}"
    try:
        upstream = requests.post(
            "https://api.razorpay.com/v1/orders",
            auth=(key_id, key_secret),
            json={
                "amount": plan["amount_paise"],
                "currency": "INR",
                "receipt": receipt,
                "notes": {
                    "user_id": str(user["id"]),
                    "email": user["email"],
                    "plan_id": plan["id"],
                },
            },
            timeout=20,
        )
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail=f"Could not reach Razorpay: {exc}") from exc

    if not upstream.ok:
        raise HTTPException(
            status_code=502,
            detail=f"Razorpay order creation failed ({upstream.status_code}).",
        )

    order = upstream.json()
    order_id = order.get("id")
    if not order_id:
        raise HTTPException(status_code=502, detail="Razorpay did not return an order ID.")

    auth_db.record_payment_order(
        order_id=order_id,
        user_id=user["id"],
        plan_id=plan["id"],
        amount_paise=plan["amount_paise"],
        currency="INR",
    )

    return {
        "order_id": order_id,
        "amount": plan["amount_paise"],
        "currency": "INR",
        "key_id": key_id,
        "mode": "test",
        "plan": plan,
    }


# TODO: add Razorpay webhook verification endpoint when upgrading to VPS + fixed domain.
@app.post("/billing/verify")
@app.post("/billing/verify-payment")
def billing_verify_payment(payload: VerifyPaymentRequest, request: Request):
    user = _require_user(request)
    if os.environ.get("RAZORPAY_KEY_ID", "").strip().startswith("rzp_live_"):
        raise HTTPException(status_code=503, detail="Live Razorpay keys (rzp_live_) are disabled in demo/test mode.")
    key_id, key_secret = _razorpay_creds()
    if not key_id or not key_secret:
        raise HTTPException(status_code=503, detail="Razorpay test mode is not configured on the backend.")

    order_row = auth_db.get_payment_order(payload.razorpay_order_id, user["id"])
    if not order_row:
        raise HTTPException(status_code=404, detail="Order not found for your account.")

    expected_sig = hmac.new(
        key_secret.encode("utf-8"),
        f"{payload.razorpay_order_id}|{payload.razorpay_payment_id}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(expected_sig, payload.razorpay_signature.strip()):
        raise HTTPException(status_code=400, detail="Invalid Razorpay payment signature.")

    try:
        upstream = requests.get(
            f"https://api.razorpay.com/v1/payments/{payload.razorpay_payment_id}",
            auth=(key_id, key_secret),
            timeout=20,
        )
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail=f"Could not verify payment with Razorpay: {exc}") from exc

    if not upstream.ok:
        raise HTTPException(status_code=402, detail="Payment could not be confirmed with Razorpay.")

    payment = upstream.json()
    if (
        payment.get("order_id") != payload.razorpay_order_id
        or int(payment.get("amount") or 0) != int(order_row["amount_paise"])
        or payment.get("status") not in {"captured", "authorized"}
    ):
        raise HTTPException(
            status_code=402,
            detail="Payment is not captured/authorized for this order yet.",
        )

    plan = SUBSCRIPTION_PLANS.get(order_row["plan_id"])
    if not plan:
        raise HTTPException(status_code=400, detail="Unknown plan on order.")

    sub = auth_db.activate_subscription(
        user_id=user["id"],
        plan_id=plan["id"],
        duration_days=plan["duration_days"],
        order_id=payload.razorpay_order_id,
        payment_id=payload.razorpay_payment_id,
    )
    return {
        "ok": True,
        "message": f"{plan['name']} subscription activated!",
        "subscription": sub,
    }


@app.post("/billing/cancel")
def billing_cancel(request: Request):
    user = _require_user(request)
    sub = auth_db.cancel_user_subscription(user["id"])
    return {"ok": True, "subscription": sub}


# ---------- Built Frontend Static Assets & SPA Fallback ----------
_API_PREFIXES = ("auth", "api", "clips", "jobs", "settings", "billing", "media", "test-media", "avatars")

if (DIST_DIR / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=str(DIST_DIR / "assets")), name="spa-assets")


@app.api_route("/{full_path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH"])
def spa_fallback(full_path: str, request: Request):
    clean = full_path.lstrip("/")
    first_seg = clean.split("/", 1)[0] if clean else ""
    if first_seg in _API_PREFIXES or request.method != "GET":
        return JSONResponse(status_code=404, content={"detail": "Not found"})

    if clean:
        candidate = (DIST_DIR / clean).resolve()
        if str(candidate).startswith(str(DIST_DIR.resolve())) and candidate.is_file():
            return FileResponse(str(candidate))

    index_html = DIST_DIR / "index.html"
    if index_html.is_file():
        return FileResponse(str(index_html))

    return JSONResponse(
        status_code=404,
        content={"detail": "Frontend build not found. Run npm run build:web first."},
    )
