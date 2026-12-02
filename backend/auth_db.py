"""SQLite user auth, httpOnly session cookies, and 6-digit email OTP storage."""

from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import smtplib
import sqlite3
import threading
import time
from email.message import EmailMessage
from pathlib import Path
from typing import Any

DB_PATH = Path(__file__).with_name("mr_clipper_auth.db")
COOKIE_NAME = "mr_clipper_session"
OTP_TTL_SECONDS = 300
RESEND_COOLDOWN_SECONDS = 30
MAX_OTP_ATTEMPTS = 5
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

_LOCK = threading.Lock()


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


_CONN = _connect()


def init_db() -> None:
    with _LOCK:
        _CONN.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created_at REAL NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                expires_at REAL NOT NULL,
                remember INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS otp_codes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT NOT NULL,
                purpose TEXT NOT NULL,
                name TEXT,
                password_hash TEXT,
                code_hash TEXT NOT NULL,
                expires_at REAL NOT NULL,
                resend_available_at REAL NOT NULL,
                attempts_left INTEGER NOT NULL DEFAULT 5,
                used INTEGER NOT NULL DEFAULT 0,
                created_at REAL NOT NULL
            );

            CREATE TABLE IF NOT EXISTS rate_limits (
                key TEXT PRIMARY KEY,
                count INTEGER NOT NULL,
                window_start REAL NOT NULL
            );

            CREATE TABLE IF NOT EXISTS user_keys (
                user_id INTEGER PRIMARY KEY,
                youtube_api_key TEXT NOT NULL DEFAULT '',
                zernio_api_key TEXT NOT NULL DEFAULT '',
                youtube_account_id TEXT NOT NULL DEFAULT '',
                instagram_account_id TEXT NOT NULL DEFAULT '',
                updated_at REAL NOT NULL DEFAULT 0,
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS payment_orders (
                order_id TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                plan_id TEXT NOT NULL,
                amount_paise INTEGER NOT NULL,
                currency TEXT NOT NULL DEFAULT 'INR',
                status TEXT NOT NULL DEFAULT 'created',
                payment_id TEXT,
                created_at REAL NOT NULL,
                paid_at REAL,
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS subscriptions (
                user_id INTEGER PRIMARY KEY,
                plan_id TEXT NOT NULL,
                status TEXT NOT NULL,
                razorpay_order_id TEXT,
                razorpay_payment_id TEXT,
                started_at REAL NOT NULL,
                current_period_end REAL NOT NULL,
                updated_at REAL NOT NULL,
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            );
            """
        )
        cols = {row["name"] for row in _CONN.execute("PRAGMA table_info(users)").fetchall()}
        if "handle" not in cols:
            _CONN.execute("ALTER TABLE users ADD COLUMN handle TEXT NOT NULL DEFAULT ''")
        if "bio" not in cols:
            _CONN.execute("ALTER TABLE users ADD COLUMN bio TEXT NOT NULL DEFAULT ''")
        if "avatar_url" not in cols:
            _CONN.execute("ALTER TABLE users ADD COLUMN avatar_url TEXT NOT NULL DEFAULT ''")

        sess_cols = {row["name"] for row in _CONN.execute("PRAGMA table_info(sessions)").fetchall()}
        if "last_seen_at" not in sess_cols:
            _CONN.execute("ALTER TABLE sessions ADD COLUMN last_seen_at REAL NOT NULL DEFAULT 0")
        if "idle_timeout" not in sess_cols:
            _CONN.execute("ALTER TABLE sessions ADD COLUMN idle_timeout INTEGER NOT NULL DEFAULT 120")

        # Require fresh login whenever the host device/server restarts
        _CONN.execute("DELETE FROM sessions")
        _CONN.commit()


init_db()


def normalize_email(email: str) -> str:
    return (email or "").strip().lower()


def validate_email(email: str) -> bool:
    return bool(EMAIL_RE.match(normalize_email(email)))


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 600_000)
    return f"pbkdf2_sha256$600000${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, iters_str, salt_hex, hash_hex = stored.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iters = int(iters_str)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
    except ValueError:
        return False
    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iters)
    return hmac.compare_digest(actual, expected)


def _hash_value(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _load_backend_dotenv() -> None:
    env_path = Path(__file__).with_name(".env")
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key:
            os.environ.setdefault(key, val)


_load_backend_dotenv()


def get_email_provider() -> str:
    explicit = os.environ.get("EMAIL_PROVIDER", "").strip().lower()
    if explicit in {"brevo", "resend", "smtp", "log"}:
        return explicit
    if os.environ.get("BREVO_API_KEY", "").strip():
        return "brevo"
    if os.environ.get("RESEND_API_KEY", "").strip():
        return "resend"
    if (
        os.environ.get("SMTP_HOST", "").strip()
        and os.environ.get("SMTP_USER", "").strip()
        and os.environ.get("SMTP_PASS", "").strip()
    ):
        return "smtp"
    return "log"


def is_email_configured() -> bool:
    provider = get_email_provider()
    from_addr = (
        os.environ.get("EMAIL_FROM_ADDRESS", "").strip()
        or os.environ.get("SMTP_USER", "").strip()
    )
    if provider == "brevo":
        return bool(os.environ.get("BREVO_API_KEY", "").strip() and from_addr)
    if provider == "resend":
        return bool(os.environ.get("RESEND_API_KEY", "").strip() and from_addr)
    if provider == "smtp":
        return bool(
            os.environ.get("SMTP_HOST", "").strip()
            and os.environ.get("SMTP_USER", "").strip()
            and os.environ.get("SMTP_PASS", "").strip()
        )
    return False


def _deliver_otp_email(email: str, code: str, purpose: str) -> None:
    import requests as http_requests

    subject = (
        "Mr Clipper — Verify your email"
        if purpose == "signup"
        else "Mr Clipper — Password reset code"
    )
    body = (
        f"Your Mr Clipper verification code is: {code}\n\n"
        f"It expires in 5 minutes. If you did not request this, you can ignore this email."
    )
    provider = get_email_provider()
    from_name = os.environ.get("EMAIL_FROM_NAME", "Mr Clipper").strip() or "Mr Clipper"
    from_email = (
        os.environ.get("EMAIL_FROM_ADDRESS", "").strip()
        or os.environ.get("SMTP_USER", "").strip()
        or "no-reply@mrclipper.local"
    )

    if provider == "brevo":
        api_key = os.environ.get("BREVO_API_KEY", "").strip()
        if not api_key or not os.environ.get("EMAIL_FROM_ADDRESS", "").strip():
            raise RuntimeError("Email provider not configured")
        resp = http_requests.post(
            "https://api.brevo.com/v3/smtp/email",
            headers={"api-key": api_key, "Content-Type": "application/json"},
            json={
                "sender": {"name": from_name, "email": from_email},
                "to": [{"email": email}],
                "subject": subject,
                "textContent": body,
            },
            timeout=15,
        )
        if not resp.ok:
            raise RuntimeError("Brevo delivery failed")
        return

    if provider == "resend":
        api_key = os.environ.get("RESEND_API_KEY", "").strip()
        if not api_key or not os.environ.get("EMAIL_FROM_ADDRESS", "").strip():
            raise RuntimeError("Email provider not configured")
        resp = http_requests.post(
            "https://api.resend.com/emails",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "from": f"{from_name} <{from_email}>",
                "to": [email],
                "subject": subject,
                "text": body,
            },
            timeout=15,
        )
        if not resp.ok:
            raise RuntimeError("Resend delivery failed")
        return

    if provider == "smtp":
        smtp_host = os.environ.get("SMTP_HOST", "").strip()
        smtp_user = os.environ.get("SMTP_USER", "").strip()
        smtp_pass = os.environ.get("SMTP_PASS", "").strip()
        smtp_port = int(os.environ.get("SMTP_PORT", "587"))
        smtp_from = os.environ.get("SMTP_FROM", "").strip() or f"{from_name} <{from_email}>"
        if not (smtp_host and smtp_user and smtp_pass):
            raise RuntimeError("SMTP not configured")
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = smtp_from
        msg["To"] = email
        msg.set_content(body)
        if smtp_port == 465:
            with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=15) as server:
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
        else:
            with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
                server.ehlo()
                server.starttls()
                server.ehlo()
                server.login(smtp_user, smtp_pass)
                server.send_message(msg)
        return

    # EMAIL_PROVIDER=log
    if os.environ.get("DEV_PRINT_OTP", "0").strip() == "1":
        print(f"[DEV_PRINT_OTP] purpose={purpose} email={email} code={code}", flush=True)


def check_rate_limit(key: str, max_attempts: int = 8, window_seconds: int = 60) -> bool:
    """Return True if request is allowed, False if rate-limited."""
    now = time.time()
    with _LOCK:
        row = _CONN.execute(
            "SELECT count, window_start FROM rate_limits WHERE key = ?", (key,)
        ).fetchone()
        if not row or (now - row["window_start"]) > window_seconds:
            _CONN.execute(
                "INSERT OR REPLACE INTO rate_limits (key, count, window_start) VALUES (?, 1, ?)",
                (key, now),
            )
            _CONN.commit()
            return True
        if row["count"] >= max_attempts:
            return False
        _CONN.execute(
            "UPDATE rate_limits SET count = count + 1 WHERE key = ?",
            (key,),
        )
        _CONN.commit()
        return True


def reset_rate_limit(key: str) -> None:
    with _LOCK:
        _CONN.execute("DELETE FROM rate_limits WHERE key = ?", (key,))
        _CONN.commit()


def check_email_and_ip_rate_limit(
    action: str,
    ip: str,
    email: str,
    max_ip: int = 15,
    max_email: int = 8,
    window_seconds: int = 60,
) -> bool:
    norm = normalize_email(email)
    ip_ok = check_rate_limit(f"{action}:ip:{ip}", max_attempts=max_ip, window_seconds=window_seconds)
    email_ok = check_rate_limit(f"{action}:email:{norm}", max_attempts=max_email, window_seconds=window_seconds)
    return ip_ok and email_ok


def public_user_dict(row: sqlite3.Row | dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "handle": row["handle"] if "handle" in row.keys() else "",
        "bio": row["bio"] if "bio" in row.keys() else "",
        "avatar_url": row["avatar_url"] if "avatar_url" in row.keys() else "",
        "created_at": row["created_at"] if "created_at" in row.keys() else None,
    }


def get_user_by_email(email: str) -> dict[str, Any] | None:
    norm = normalize_email(email)
    with _LOCK:
        row = _CONN.execute(
            "SELECT id, name, email, handle, bio, avatar_url, password_hash, created_at FROM users WHERE email = ?",
            (norm,),
        ).fetchone()
    return dict(row) if row else None


def get_user_by_id(user_id: int) -> dict[str, Any] | None:
    with _LOCK:
        row = _CONN.execute(
            "SELECT id, name, email, handle, bio, avatar_url, created_at FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
    return public_user_dict(row) if row else None


def update_user_profile(user_id: int, name: str, handle: str, bio: str) -> dict[str, Any] | None:
    clean_name = name.strip()[:60]
    clean_handle = handle.strip().lstrip("@")[:32]
    if clean_handle:
        clean_handle = f"@{clean_handle}"
    clean_bio = bio.strip()[:240]
    with _LOCK:
        _CONN.execute(
            "UPDATE users SET name = ?, handle = ?, bio = ? WHERE id = ?",
            (clean_name, clean_handle, clean_bio, user_id),
        )
        _CONN.commit()
    return get_user_by_id(user_id)


def update_user_avatar(user_id: int, avatar_url: str) -> dict[str, Any] | None:
    with _LOCK:
        _CONN.execute(
            "UPDATE users SET avatar_url = ? WHERE id = ?",
            (avatar_url, user_id),
        )
        _CONN.commit()
    return get_user_by_id(user_id)


def create_signup_otp(name: str, email: str, password: str) -> tuple[int, dict[str, Any]]:
    norm = normalize_email(email)
    now = time.time()
    with _LOCK:
        existing = _CONN.execute("SELECT id FROM users WHERE email = ?", (norm,)).fetchone()
        if existing:
            return 409, {"detail": "An account with this email already exists."}

        recent = _CONN.execute(
            """
            SELECT resend_available_at FROM otp_codes
            WHERE email = ? AND purpose = 'signup' AND used = 0
            ORDER BY id DESC LIMIT 1
            """,
            (norm,),
        ).fetchone()
        if recent and recent["resend_available_at"] > now:
            wait_s = max(1, int(recent["resend_available_at"] - now))
            return 429, {"detail": f"Please wait {wait_s}s before requesting another code."}

        code = f"{secrets.randbelow(900000) + 100000}"
        _CONN.execute(
            "UPDATE otp_codes SET used = 1 WHERE email = ? AND purpose = 'signup' AND used = 0",
            (norm,),
        )
        _CONN.execute(
            """
            INSERT INTO otp_codes
            (email, purpose, name, password_hash, code_hash, expires_at, resend_available_at, attempts_left, used, created_at)
            VALUES (?, 'signup', ?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                norm,
                name.strip(),
                hash_password(password),
                _hash_value(f"signup:{norm}:{code}"),
                now + OTP_TTL_SECONDS,
                now + RESEND_COOLDOWN_SECONDS,
                MAX_OTP_ATTEMPTS,
                now,
            ),
        )
        _CONN.commit()

    try:
        _deliver_otp_email(norm, code, "signup")
    except Exception:
        with _LOCK:
            _CONN.execute(
                "UPDATE otp_codes SET used = 1 WHERE email = ? AND purpose = 'signup' AND used = 0",
                (norm,),
            )
            _CONN.commit()
        return 502, {"detail": "Could not send the email, try again"}
    return 200, {
        "message": "Verification code sent.",
        "expires_in": OTP_TTL_SECONDS,
        "resend_in": RESEND_COOLDOWN_SECONDS,
    }


def resend_signup_otp(email: str) -> tuple[int, dict[str, Any]]:
    norm = normalize_email(email)
    now = time.time()
    with _LOCK:
        existing = _CONN.execute("SELECT id FROM users WHERE email = ?", (norm,)).fetchone()
        if existing:
            return 409, {"detail": "An account with this email already exists."}

        latest = _CONN.execute(
            """
            SELECT id, name, password_hash, resend_available_at FROM otp_codes
            WHERE email = ? AND purpose = 'signup' AND used = 0
            ORDER BY id DESC LIMIT 1
            """,
            (norm,),
        ).fetchone()
        if not latest:
            return 400, {"detail": "No pending signup found. Please submit your details again."}
        if latest["resend_available_at"] > now:
            wait_s = max(1, int(latest["resend_available_at"] - now))
            return 429, {"detail": f"Please wait {wait_s}s before resending."}

        code = f"{secrets.randbelow(900000) + 100000}"
        _CONN.execute("UPDATE otp_codes SET used = 1 WHERE id = ?", (latest["id"],))
        _CONN.execute(
            """
            INSERT INTO otp_codes
            (email, purpose, name, password_hash, code_hash, expires_at, resend_available_at, attempts_left, used, created_at)
            VALUES (?, 'signup', ?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                norm,
                latest["name"],
                latest["password_hash"],
                _hash_value(f"signup:{norm}:{code}"),
                now + OTP_TTL_SECONDS,
                now + RESEND_COOLDOWN_SECONDS,
                MAX_OTP_ATTEMPTS,
                now,
            ),
        )
        _CONN.commit()

    try:
        _deliver_otp_email(norm, code, "signup")
    except Exception:
        return 502, {"detail": "Could not send the email, try again"}
    return 200, {
        "message": "New verification code sent.",
        "expires_in": OTP_TTL_SECONDS,
        "resend_in": RESEND_COOLDOWN_SECONDS,
    }


def verify_signup_otp(email: str, otp: str) -> tuple[int, dict[str, Any]]:
    norm = normalize_email(email)
    code = (otp or "").strip()
    now = time.time()
    with _LOCK:
        existing = _CONN.execute("SELECT id FROM users WHERE email = ?", (norm,)).fetchone()
        if existing:
            return 409, {"detail": "An account with this email already exists."}

        row = _CONN.execute(
            """
            SELECT * FROM otp_codes
            WHERE email = ? AND purpose = 'signup' AND used = 0
            ORDER BY id DESC LIMIT 1
            """,
            (norm,),
        ).fetchone()
        if not row:
            return 400, {"detail": "No active code found. Please request a new code."}
        if row["expires_at"] < now:
            _CONN.execute("UPDATE otp_codes SET used = 1 WHERE id = ?", (row["id"],))
            _CONN.commit()
            return 400, {"detail": "Verification code expired. Please request a new one."}
        if row["attempts_left"] <= 0:
            return 429, {"detail": "Too many failed attempts. Please request a new code.", "attempts_left": 0}

        expected_hash = _hash_value(f"signup:{norm}:{code}")
        if not hmac.compare_digest(row["code_hash"], expected_hash):
            remaining = max(0, row["attempts_left"] - 1)
            _CONN.execute(
                "UPDATE otp_codes SET attempts_left = ?, used = ? WHERE id = ?",
                (remaining, 1 if remaining == 0 else 0, row["id"]),
            )
            _CONN.commit()
            if remaining == 0:
                return 429, {
                    "detail": "Too many failed attempts. Please request a new code.",
                    "attempts_left": 0,
                }
            return 400, {
                "detail": "Incorrect verification code.",
                "attempts_left": remaining,
            }

        cur = _CONN.execute(
            "INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
            (row["name"], norm, row["password_hash"], now),
        )
        user_id = cur.lastrowid
        _CONN.execute("UPDATE otp_codes SET used = 1 WHERE id = ?", (row["id"],))
        _CONN.commit()

    return 201, {"user": get_user_by_id(user_id)}


def create_forgot_otp(email: str) -> tuple[int, dict[str, Any]]:
    norm = normalize_email(email)
    now = time.time()
    neutral = {
        "message": "If an account exists for this email, we sent a 6-digit code.",
        "expires_in": OTP_TTL_SECONDS,
        "resend_in": RESEND_COOLDOWN_SECONDS,
    }
    with _LOCK:
        user = _CONN.execute("SELECT id FROM users WHERE email = ?", (norm,)).fetchone()
        if not user:
            return 200, neutral
        recent = _CONN.execute(
            """
            SELECT resend_available_at FROM otp_codes
            WHERE email = ? AND purpose = 'forgot' AND used = 0
            ORDER BY id DESC LIMIT 1
            """,
            (norm,),
        ).fetchone()
        if recent and recent["resend_available_at"] > now:
            return 200, neutral

        code = f"{secrets.randbelow(900000) + 100000}"
        _CONN.execute(
            "UPDATE otp_codes SET used = 1 WHERE email = ? AND purpose = 'forgot' AND used = 0",
            (norm,),
        )
        _CONN.execute(
            """
            INSERT INTO otp_codes
            (email, purpose, code_hash, expires_at, resend_available_at, attempts_left, used, created_at)
            VALUES (?, 'forgot', ?, ?, ?, ?, 0, ?)
            """,
            (
                norm,
                _hash_value(f"forgot:{norm}:{code}"),
                now + OTP_TTL_SECONDS,
                now + RESEND_COOLDOWN_SECONDS,
                MAX_OTP_ATTEMPTS,
                now,
            ),
        )
        _CONN.commit()

    try:
        _deliver_otp_email(norm, code, "forgot")
    except Exception:
        print("[AUTH EMAIL] forgot OTP delivery failed", flush=True)
    return 200, neutral


def resend_forgot_otp(email: str) -> tuple[int, dict[str, Any]]:
    norm = normalize_email(email)
    now = time.time()
    neutral = {
        "message": "If an account exists for this email, we sent a 6-digit code.",
        "expires_in": OTP_TTL_SECONDS,
        "resend_in": RESEND_COOLDOWN_SECONDS,
    }
    with _LOCK:
        user = _CONN.execute("SELECT id FROM users WHERE email = ?", (norm,)).fetchone()
        latest = _CONN.execute(
            """
            SELECT id, resend_available_at FROM otp_codes
            WHERE email = ? AND purpose = 'forgot' AND used = 0
            ORDER BY id DESC LIMIT 1
            """,
            (norm,),
        ).fetchone()
        if latest and latest["resend_available_at"] > now:
            wait_s = max(1, int(latest["resend_available_at"] - now))
            return 429, {"detail": f"Please wait {wait_s}s before resending."}
        if not user:
            return 200, neutral

        code = f"{secrets.randbelow(900000) + 100000}"
        _CONN.execute(
            "UPDATE otp_codes SET used = 1 WHERE email = ? AND purpose = 'forgot' AND used = 0",
            (norm,),
        )
        _CONN.execute(
            """
            INSERT INTO otp_codes
            (email, purpose, code_hash, expires_at, resend_available_at, attempts_left, used, created_at)
            VALUES (?, 'forgot', ?, ?, ?, ?, 0, ?)
            """,
            (
                norm,
                _hash_value(f"forgot:{norm}:{code}"),
                now + OTP_TTL_SECONDS,
                now + RESEND_COOLDOWN_SECONDS,
                MAX_OTP_ATTEMPTS,
                now,
            ),
        )
        _CONN.commit()

    try:
        _deliver_otp_email(norm, code, "forgot")
    except Exception:
        print("[AUTH EMAIL] forgot OTP delivery failed", flush=True)
    return 200, neutral


def verify_forgot_otp(email: str, otp: str, new_password: str) -> tuple[int, dict[str, Any]]:
    norm = normalize_email(email)
    code = (otp or "").strip()
    now = time.time()
    with _LOCK:
        row = _CONN.execute(
            """
            SELECT * FROM otp_codes
            WHERE email = ? AND purpose = 'forgot' AND used = 0
            ORDER BY id DESC LIMIT 1
            """,
            (norm,),
        ).fetchone()
        if not row:
            return 400, {"detail": "Code expired or invalid. Please request a new one."}
        if row["expires_at"] < now:
            _CONN.execute("UPDATE otp_codes SET used = 1 WHERE id = ?", (row["id"],))
            _CONN.commit()
            return 400, {"detail": "Code expired. Please request a new one."}
        if row["attempts_left"] <= 0:
            return 429, {"detail": "Too many failed attempts. Please request a new code.", "attempts_left": 0}

        expected_hash = _hash_value(f"forgot:{norm}:{code}")
        if not hmac.compare_digest(row["code_hash"], expected_hash):
            remaining = max(0, row["attempts_left"] - 1)
            _CONN.execute(
                "UPDATE otp_codes SET attempts_left = ?, used = ? WHERE id = ?",
                (remaining, 1 if remaining == 0 else 0, row["id"]),
            )
            _CONN.commit()
            if remaining == 0:
                return 429, {
                    "detail": "Too many failed attempts. Please request a new code.",
                    "attempts_left": 0,
                }
            return 400, {
                "detail": "Incorrect verification code.",
                "attempts_left": remaining,
            }

        user = _CONN.execute("SELECT id FROM users WHERE email = ?", (norm,)).fetchone()
        if not user:
            return 400, {"detail": "Code expired or invalid."}

        _CONN.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (hash_password(new_password), user["id"]),
        )
        _CONN.execute("UPDATE otp_codes SET used = 1 WHERE id = ?", (row["id"],))
        _CONN.execute("DELETE FROM sessions WHERE user_id = ?", (user["id"],))
        _CONN.commit()

    return 200, {"message": "Password updated"}


SESSION_IDLE_SECONDS = 120


def create_session(user_id: int, remember: bool = False) -> tuple[str, int]:
    token = secrets.token_urlsafe(32)
    now = time.time()
    ttl = 24 * 3600
    expires_at = now + ttl
    with _LOCK:
        _CONN.execute(
            """
            INSERT INTO sessions (token_hash, user_id, expires_at, remember, last_seen_at, idle_timeout)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (_hash_value(token), user_id, expires_at, 0, now, SESSION_IDLE_SECONDS),
        )
        _CONN.commit()
    return token, ttl


def get_session_user(token: str | None) -> dict[str, Any] | None:
    if not token:
        return None
    now = time.time()
    token_hash = _hash_value(token)
    with _LOCK:
        row = _CONN.execute(
            """
            SELECT u.id, u.name, u.email, u.handle, u.bio, u.avatar_url, u.created_at,
                   s.expires_at, s.last_seen_at, s.idle_timeout
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token_hash = ?
            """,
            (token_hash,),
        ).fetchone()
        if not row:
            return None
        last_seen = float(row["last_seen_at"] or 0)
        idle_limit = int(row["idle_timeout"] or SESSION_IDLE_SECONDS)
        if row["expires_at"] < now or (last_seen > 0 and (now - last_seen) > idle_limit):
            _CONN.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))
            _CONN.commit()
            return None
        _CONN.execute(
            "UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?",
            (now, token_hash),
        )
        _CONN.commit()
        return public_user_dict(row)


def delete_session(token: str | None) -> None:
    if not token:
        return
    with _LOCK:
        _CONN.execute("DELETE FROM sessions WHERE token_hash = ?", (_hash_value(token),))
        _CONN.commit()


def _mask_secret(value: str) -> str | None:
    if not value:
        return None
    if len(value) <= 6:
        return "••••"
    return f"••••{value[-4:]}"


def _get_fernet():
    key = os.environ.get("APP_ENCRYPTION_KEY", "").strip()
    if not key:
        return None
    try:
        from cryptography.fernet import Fernet
        return Fernet(key.encode("utf-8"))
    except Exception:
        return None


def is_encryption_configured() -> bool:
    return _get_fernet() is not None


def _encrypt_secret(value: str) -> str:
    clean = (value or "").strip()
    if not clean:
        return ""
    fernet = _get_fernet()
    if not fernet:
        raise ValueError("APP_ENCRYPTION_KEY is not configured on the server.")
    return "enc:" + fernet.encrypt(clean.encode("utf-8")).decode("ascii")


def _decrypt_secret(value: str) -> str:
    raw = (value or "").strip()
    if not raw:
        return ""
    if not raw.startswith("enc:"):
        return raw
    fernet = _get_fernet()
    if not fernet:
        return ""
    try:
        return fernet.decrypt(raw[4:].encode("ascii")).decode("utf-8")
    except Exception:
        return ""


def get_user_keys(user_id: int) -> dict[str, str]:
    with _LOCK:
        row = _CONN.execute(
            """
            SELECT youtube_api_key, zernio_api_key, youtube_account_id, instagram_account_id
            FROM user_keys WHERE user_id = ?
            """,
            (user_id,),
        ).fetchone()
    if not row:
        return {
            "youtube_api_key": "",
            "zernio_api_key": "",
            "youtube_account_id": "",
            "instagram_account_id": "",
        }
    return {
        "youtube_api_key": _decrypt_secret(row["youtube_api_key"]),
        "zernio_api_key": _decrypt_secret(row["zernio_api_key"]),
        "youtube_account_id": _decrypt_secret(row["youtube_account_id"]),
        "instagram_account_id": _decrypt_secret(row["instagram_account_id"]),
    }


def get_user_keys_status(user_id: int) -> dict[str, Any]:
    keys = get_user_keys(user_id)
    return {
        "youtube_api_key_set": bool(keys["youtube_api_key"]),
        "zernio_api_key_set": bool(keys["zernio_api_key"]),
        "youtube_account_set": bool(keys["youtube_account_id"]),
        "instagram_account_set": bool(keys["instagram_account_id"]),
        "encryption_configured": is_encryption_configured(),
    }


def upsert_user_keys(
    user_id: int,
    youtube_api_key: str | None = None,
    zernio_api_key: str | None = None,
    youtube_account_id: str | None = None,
    instagram_account_id: str | None = None,
) -> dict[str, Any]:
    current = get_user_keys(user_id)
    next_yt_key = current["youtube_api_key"] if youtube_api_key is None else youtube_api_key.strip()
    next_zn_key = current["zernio_api_key"] if zernio_api_key is None else zernio_api_key.strip()
    next_yt_acc = current["youtube_account_id"] if youtube_account_id is None else youtube_account_id.strip()
    next_ig_acc = current["instagram_account_id"] if instagram_account_id is None else instagram_account_id.strip()

    enc_yt_key = _encrypt_secret(next_yt_key)
    enc_zn_key = _encrypt_secret(next_zn_key)
    enc_yt_acc = _encrypt_secret(next_yt_acc)
    enc_ig_acc = _encrypt_secret(next_ig_acc)

    with _LOCK:
        _CONN.execute(
            """
            INSERT INTO user_keys
            (user_id, youtube_api_key, zernio_api_key, youtube_account_id, instagram_account_id, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                youtube_api_key = excluded.youtube_api_key,
                zernio_api_key = excluded.zernio_api_key,
                youtube_account_id = excluded.youtube_account_id,
                instagram_account_id = excluded.instagram_account_id,
                updated_at = excluded.updated_at
            """,
            (user_id, enc_yt_key, enc_zn_key, enc_yt_acc, enc_ig_acc, time.time()),
        )
        _CONN.commit()
    return get_user_keys_status(user_id)


def clear_user_key(user_id: int, field: str) -> dict[str, Any]:
    allowed = {
        "youtube_api_key",
        "zernio_api_key",
        "youtube_account_id",
        "instagram_account_id",
    }
    if field not in allowed:
        raise ValueError("Invalid key field")
    with _LOCK:
        _CONN.execute(
            f"UPDATE user_keys SET {field} = '', updated_at = ? WHERE user_id = ?",
            (time.time(), user_id),
        )
        _CONN.commit()
    return get_user_keys_status(user_id)


def record_payment_order(
    order_id: str,
    user_id: int,
    plan_id: str,
    amount_paise: int,
    currency: str = "INR",
) -> None:
    with _LOCK:
        _CONN.execute(
            """
            INSERT INTO payment_orders (order_id, user_id, plan_id, amount_paise, currency, status, created_at)
            VALUES (?, ?, ?, ?, ?, 'created', ?)
            """,
            (order_id, user_id, plan_id, amount_paise, currency, time.time()),
        )
        _CONN.commit()


def get_payment_order(order_id: str, user_id: int) -> dict[str, Any] | None:
    with _LOCK:
        row = _CONN.execute(
            "SELECT * FROM payment_orders WHERE order_id = ? AND user_id = ?",
            (order_id, user_id),
        ).fetchone()
    return dict(row) if row else None


def activate_subscription(
    user_id: int,
    plan_id: str,
    duration_days: int,
    order_id: str,
    payment_id: str,
) -> dict[str, Any]:
    now = time.time()
    period_end = now + duration_days * 86400
    with _LOCK:
        _CONN.execute(
            """
            UPDATE payment_orders
            SET status = 'paid', payment_id = ?, paid_at = ?
            WHERE order_id = ? AND user_id = ?
            """,
            (payment_id, now, order_id, user_id),
        )
        _CONN.execute(
            """
            INSERT INTO subscriptions
            (user_id, plan_id, status, razorpay_order_id, razorpay_payment_id, started_at, current_period_end, updated_at)
            VALUES (?, ?, 'active', ?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                plan_id = excluded.plan_id,
                status = 'active',
                razorpay_order_id = excluded.razorpay_order_id,
                razorpay_payment_id = excluded.razorpay_payment_id,
                started_at = excluded.started_at,
                current_period_end = excluded.current_period_end,
                updated_at = excluded.updated_at
            """,
            (user_id, plan_id, order_id, payment_id, now, period_end, now),
        )
        _CONN.commit()
    return get_user_subscription(user_id)


def get_user_subscription(user_id: int) -> dict[str, Any]:
    now = time.time()
    with _LOCK:
        row = _CONN.execute(
            "SELECT * FROM subscriptions WHERE user_id = ?",
            (user_id,),
        ).fetchone()
    if not row:
        return {
            "plan_id": "free",
            "status": "free",
            "is_pro": False,
            "current_period_end": None,
            "razorpay_payment_id": None,
        }
    data = dict(row)
    active = data["status"] == "active" and data["current_period_end"] > now
    return {
        "plan_id": data["plan_id"] if active else "free",
        "status": data["status"] if active else ("canceled" if data["status"] == "canceled" else "expired"),
        "is_pro": active and data["plan_id"] != "free",
        "current_period_end": data["current_period_end"],
        "razorpay_payment_id": data["razorpay_payment_id"],
        "razorpay_order_id": data["razorpay_order_id"],
    }


def cancel_user_subscription(user_id: int) -> dict[str, Any]:
    with _LOCK:
        _CONN.execute(
            "UPDATE subscriptions SET status = 'canceled', updated_at = ? WHERE user_id = ?",
            (time.time(), user_id),
        )
        _CONN.commit()
    return get_user_subscription(user_id)


def list_user_orders(user_id: int) -> list[dict[str, Any]]:
    with _LOCK:
        rows = _CONN.execute(
            """
            SELECT order_id, plan_id, amount_paise, currency, status, payment_id, created_at, paid_at
            FROM payment_orders
            WHERE user_id = ?
            ORDER BY created_at DESC LIMIT 10
            """,
            (user_id,),
        ).fetchall()
    return [dict(r) for r in rows]
