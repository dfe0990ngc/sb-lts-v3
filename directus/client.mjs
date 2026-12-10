// Shared Directus 11 REST helper for schema migration and seeding scripts (Node 20+).
export const DIRECTUS_URL = (process.env.DIRECTUS_URL || 'http://localhost:8055').replace(/\/+$/, '');

let authToken = process.env.DIRECTUS_TOKEN || '';

export async function authenticate() {
  if (authToken) return authToken;
  const email = process.env.DIRECTUS_ADMIN_EMAIL;
  const password = process.env.DIRECTUS_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error('Provide DIRECTUS_TOKEN or both DIRECTUS_ADMIN_EMAIL and DIRECTUS_ADMIN_PASSWORD in environment variables.');
  }
  const res = await fetch(`${DIRECTUS_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.data?.access_token) {
    throw new Error(`Directus login failed: ${json.errors?.[0]?.message || res.statusText}`);
  }
  authToken = json.data.access_token;
  return authToken;
}

export async function req(method, path, body) {
  const token = await authenticate();
  const res = await fetch(`${DIRECTUS_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json.errors?.[0]?.message || res.statusText;
    const err = new Error(`${method} ${path} failed (${res.status}): ${msg}`);
    err.status = res.status;
    err.code = json.errors?.[0]?.extensions?.code;
    throw err;
  }
  return json.data;
}

export const get = (path) => req('GET', path);
export const post = (path, body) => req('POST', path, body);
export const patch = (path, body) => req('PATCH', path, body);

export function slug(s) {
  return String(s || '').trim().toLowerCase();
}
