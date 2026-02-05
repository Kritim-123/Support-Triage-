const API_BASE = import.meta.env.VITE_API_BASE;

export async function postJson(path, data) {
  const resp = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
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
  const resp = await fetch(`${API_BASE}${path}`);
  const body = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const msg =
      body?.detail || body?.message || `Request failed (${resp.status})`;
    throw new Error(msg);
  }
  return body;
}
