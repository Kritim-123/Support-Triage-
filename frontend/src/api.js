const API_BASE = import.meta.env.VITE_API_BASE;

const TOKEN_KEY = "auth_token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

function authHeaders() {
  const headers = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

export async function postJson(path, data) {
  const resp = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(data),
  });

  const body = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const msg =
      body?.detail || body?.message || `Request failed (${resp.status})`;
    throw new Error(msg);
  }
  return body;
}

export async function getJson(path) {
  const resp = await fetch(`${API_BASE}${path}`, {
    headers: authHeaders(),
  });
  const body = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const msg =
      body?.detail || body?.message || `Request failed (${resp.status})`;
    throw new Error(msg);
  }
  return body;
}
