const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

export const IS_DEMO = import.meta.env.VITE_DEMO === 'true';
export const GOOGLE_AUTH_ENABLED = import.meta.env.VITE_GOOGLE_AUTH === 'true';

const SERVER_UNREACHABLE_MSG = "Can't reach the server, please try again";

// In-memory demo store used ONLY when VITE_DEMO=true
let demoSessionUser = null;
const demoUsers = new Map();
const demoOtps = new Map();

function makeAuthError(message, status = 400, attemptsLeft) {
  const err = new Error(message);
  err.status = status;
  if (typeof attemptsLeft === 'number') {
    err.attempts_left = attemptsLeft;
  }
  return err;
}

async function authFetch(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    });
  } catch {
    throw makeAuthError(SERVER_UNREACHABLE_MSG, 0);
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const msg =
      (payload && typeof payload.detail === 'string' && payload.detail) ||
      `Request failed (${response.status})`;
    throw makeAuthError(msg, response.status, payload?.attempts_left);
  }

  return payload;
}

export async function requestSignupOtp({ name, email, password }) {
  if (IS_DEMO) {
    const norm = email.trim().toLowerCase();
    if (demoUsers.has(norm)) {
      throw makeAuthError('An account with this email already exists.', 409);
    }
    demoOtps.set(`signup:${norm}`, { name: name.trim(), password, attemptsLeft: 5 });
    return { message: 'Demo code sent (use 123456).', expires_in: 300, resend_in: 30 };
  }
  return authFetch('/auth/signup/request-otp', {
    method: 'POST',
    body: JSON.stringify({ name, email, password }),
  });
}

export async function resendSignupOtp({ email }) {
  if (IS_DEMO) {
    const norm = email.trim().toLowerCase();
    const pending = demoOtps.get(`signup:${norm}`);
    if (pending) pending.attemptsLeft = 5;
    return { message: 'Demo code resent (use 123456).', expires_in: 300, resend_in: 30 };
  }
  return authFetch('/auth/signup/resend', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function verifySignupOtp({ email, otp }) {
  if (IS_DEMO) {
    const norm = email.trim().toLowerCase();
    const pending = demoOtps.get(`signup:${norm}`);
    if (!pending) {
      throw makeAuthError('Code expired or invalid. Please request a new one.', 400);
    }
    if (otp !== '123456') {
      pending.attemptsLeft = Math.max(0, pending.attemptsLeft - 1);
      if (pending.attemptsLeft === 0) {
        throw makeAuthError('Too many failed attempts. Please request a new code.', 429, 0);
      }
      throw makeAuthError('Incorrect verification code.', 400, pending.attemptsLeft);
    }
    const user = { id: Date.now(), name: pending.name, email: norm };
    demoUsers.set(norm, { ...user, password: pending.password });
    demoOtps.delete(`signup:${norm}`);
    demoSessionUser = user;
    return { user };
  }
  return authFetch('/auth/signup/verify', {
    method: 'POST',
    body: JSON.stringify({ email, otp }),
  });
}

export async function loginUser({ email, password, remember }) {
  if (IS_DEMO) {
    const norm = email.trim().toLowerCase();
    const existing = demoUsers.get(norm);
    if (!existing || existing.password !== password) {
      throw makeAuthError('Wrong email or password.', 401);
    }
    demoSessionUser = { id: existing.id, name: existing.name, email: existing.email };
    return { user: demoSessionUser };
  }
  return authFetch('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, remember }),
  });
}

export async function logoutUser() {
  if (IS_DEMO) {
    demoSessionUser = null;
    return { ok: true };
  }
  return authFetch('/auth/logout', { method: 'POST' });
}

export async function getCurrentUser() {
  if (IS_DEMO) {
    if (!demoSessionUser) {
      throw makeAuthError('Not signed in.', 401);
    }
    return { user: demoSessionUser };
  }
  return authFetch('/auth/me', { method: 'GET' });
}

export async function requestForgotOtp({ email }) {
  if (IS_DEMO) {
    const norm = email.trim().toLowerCase();
    demoOtps.set(`forgot:${norm}`, { attemptsLeft: 5 });
    return {
      message: 'If an account exists for this email, we sent a 6-digit code.',
      expires_in: 300,
      resend_in: 30,
    };
  }
  return authFetch('/auth/forgot/request-otp', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function resendForgotOtp({ email }) {
  if (IS_DEMO) {
    const norm = email.trim().toLowerCase();
    const pending = demoOtps.get(`forgot:${norm}`);
    if (pending) pending.attemptsLeft = 5;
    return {
      message: 'If an account exists for this email, we sent a 6-digit code.',
      expires_in: 300,
      resend_in: 30,
    };
  }
  return authFetch('/auth/forgot/resend', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function verifyForgotOtp({ email, otp, new_password }) {
  if (IS_DEMO) {
    const norm = email.trim().toLowerCase();
    const pending = demoOtps.get(`forgot:${norm}`);
    if (!pending) {
      throw makeAuthError('Code expired or invalid.', 400);
    }
    if (otp !== '123456') {
      pending.attemptsLeft = Math.max(0, pending.attemptsLeft - 1);
      if (pending.attemptsLeft === 0) {
        throw makeAuthError('Too many failed attempts. Please request a new code.', 429, 0);
      }
      throw makeAuthError('Incorrect verification code.', 400, pending.attemptsLeft);
    }
    const existing = demoUsers.get(norm);
    if (existing) {
      existing.password = new_password;
    }
    demoOtps.delete(`forgot:${norm}`);
    return { message: 'Password updated' };
  }
  return authFetch('/auth/forgot/verify', {
    method: 'POST',
    body: JSON.stringify({ email, otp, new_password }),
  });
}

export function getGoogleAuthStartUrl() {
  return `${API_BASE}/auth/google/start`;
}

export async function updateUserProfile({ name, handle, bio }) {
  if (IS_DEMO) {
    if (demoSessionUser) {
      demoSessionUser = { ...demoSessionUser, name, handle, bio };
    }
    return { user: demoSessionUser };
  }
  return authFetch('/auth/profile', {
    method: 'PUT',
    body: JSON.stringify({ name, handle, bio }),
  });
}

export async function uploadUserAvatar(dataUrl) {
  if (IS_DEMO) {
    if (demoSessionUser) {
      demoSessionUser = { ...demoSessionUser, avatar_url: dataUrl };
    }
    return { user: demoSessionUser };
  }
  return authFetch('/auth/profile/avatar', {
    method: 'POST',
    body: JSON.stringify({ data_url: dataUrl }),
  });
}

export async function removeUserAvatar() {
  if (IS_DEMO) {
    if (demoSessionUser) {
      demoSessionUser = { ...demoSessionUser, avatar_url: '' };
    }
    return { user: demoSessionUser };
  }
  return authFetch('/auth/profile/avatar', {
    method: 'DELETE',
  });
}

export async function heartbeatSession() {
  if (IS_DEMO) {
    if (!demoSessionUser) {
      throw makeAuthError('Not signed in.', 401);
    }
    return { ok: true, idle_timeout: 120 };
  }
  return authFetch('/auth/heartbeat', { method: 'POST' });
}
