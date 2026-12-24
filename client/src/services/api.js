export async function api(path, { method = 'GET', body, token, signal } = {}) {
  const response = await fetch(`/api${path}`, {
    method, signal,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json();
  if (!response.ok) {
    const retryAfter = Number(response.headers.get('Retry-After'));
    throw Object.assign(new Error(retryAfter ? `Try again in ${retryAfter} seconds.` : result.error || 'Request failed'), { status: response.status });
  }
  return result;
}

export function readStorage(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

export function writeStorage(key, data) {
  try { localStorage.setItem(key, JSON.stringify(data)); }
  catch { /* Private or storage-constrained browsing. */ }
}
