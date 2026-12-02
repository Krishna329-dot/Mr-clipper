const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

export function getApiBase() {
  return API_BASE;
}

export function resolveMediaUrl(url) {
  if (!url) return '';
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  if (!API_BASE) return url;
  return url.startsWith('/') ? `${API_BASE}${url}` : `${API_BASE}/${url}`;
}

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });

  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const payload = await response.json();
      if (payload?.detail) {
        message = typeof payload.detail === 'string' ? payload.detail : JSON.stringify(payload.detail);
      }
    } catch {
      const text = await response.text().catch(() => '');
      if (text) message = text;
    }
    throw new Error(message);
  }

  return response.json();
}

export async function getHealth() {
  return request('/health');
}

export async function getStats() {
  return request('/stats');
}

export async function getStreams(query = 'GTA 6', limit = 25) {
  const params = new URLSearchParams({ query, limit: String(limit) });
  return request(`/streams?${params.toString()}`);
}

export async function startClipJob(payload) {
  if (!payload.gameplay_confirmed || !payload.rights_confirmed) {
    throw new Error('Both gameplay inspection and rights confirmation are required.');
  }
  return request('/jobs/clip', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function stopClipJob(jobId) {
  return request(`/jobs/${encodeURIComponent(jobId)}/stop`, {
    method: 'POST',
  });
}

export function subscribeJobEvents(jobId, onEvent, onError) {
  const es = new EventSource(`${API_BASE}/jobs/${encodeURIComponent(jobId)}/events`, {
    withCredentials: true,
  });
  es.onmessage = (event) => {
    try {
      const parsed = JSON.parse(event.data);
      onEvent(parsed);
      if (parsed.status === 'completed' || parsed.status === 'stopped' || parsed.status === 'error') {
        es.close();
      }
    } catch {
      onEvent({ status: 'running', message: event.data, clips: [] });
    }
  };
  es.onerror = (err) => {
    if (onError) onError(err);
    es.close();
  };
  return () => es.close();
}

export async function getClips() {
  return request('/clips');
}

export async function getClipById(id) {
  return request(`/clips/${encodeURIComponent(id)}`);
}

export async function approveClip(id) {
  return request(`/clips/${encodeURIComponent(id)}/approve`, {
    method: 'POST',
  });
}

export async function vetoClip(id, reason = 'Vetoed in dashboard review') {
  return request(`/clips/${encodeURIComponent(id)}/veto`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function updateClipMetadata(id, payload) {
  return request(`/clips/${encodeURIComponent(id)}/metadata`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function autoDraftClipMetadata(id) {
  return request(`/clips/${encodeURIComponent(id)}/auto-metadata`, {
    method: 'POST',
  });
}

export async function scheduleClip({ clip_id, scheduled_for, publish = false }) {
  return request('/schedule', {
    method: 'POST',
    body: JSON.stringify({ clip_id, scheduled_for, publish }),
  });
}

export async function getKeysStatus() {
  return request('/settings/keys');
}

export async function saveUserKeys(payload) {
  return request('/settings/keys', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function clearUserKey(field) {
  return request(`/settings/keys/${encodeURIComponent(field)}`, {
    method: 'DELETE',
  });
}

export async function getBillingPlans() {
  return request('/billing/plans');
}

export async function getBillingStatus() {
  return request('/billing/status');
}

export async function createBillingOrder(planId) {
  return request('/billing/create-order', {
    method: 'POST',
    body: JSON.stringify({ plan_id: planId }),
  });
}

export async function verifyBillingPayment(payload) {
  return request('/billing/verify-payment', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function cancelBillingSubscription() {
  return request('/billing/cancel', {
    method: 'POST',
  });
}
