import { API_URL, USE_MOCK } from '../config';
import { mockRequest, mockPdfUrl } from './mock';
import { nextSteps } from '../lib/workflow';

const qs = (params = {}) => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v != null && v !== '' && q.set(k, typeof v === 'object' ? JSON.stringify(v) : v));
  const s = q.toString();
  return s ? `?${s}` : '';
};
async function http(method, path, { body, params } = {}) {
  if (USE_MOCK) return mockRequest(method, path, { body, params });
  const res = await fetch(`${API_URL}${path}${qs(params)}`, { method, credentials: 'include', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 204) return { data: null };
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.errors?.[0]?.message || res.statusText), { status: res.status });
  return json;
}
// directus_* system collections live outside /items
const base = (c) => (c.startsWith('directus_') ? `/${c.slice(9)}` : `/items/${c}`);
const DATES = { filed: 'date_filed', approved: 'date_approved', transmitted: 'date_transmitted_mayor', signed: 'date_signed', published: 'date_posted', effective: 'date_effective' };
const PREFIX = { ordinance: 'ORD', resolution: 'RES', proposal: 'PRO' };

export const api = {
  login: ({ email, password }) => http('POST', '/auth/login', { body: { email, password, mode: 'session' } }),
  logout: () => http('POST', '/auth/logout', { body: { mode: 'session' } }),
  me: () => http('GET', '/users/me', { params: { fields: '*,role.name' } }).then((r) => r.data).catch((e) => { if (e.status === 401 || e.status === 403) return null; throw e; }),
  items: (c, params) => http('GET', base(c), { params }),
  item: (c, id, params) => http('GET', `${base(c)}/${id}`, { params }),
  create: (c, body) => http('POST', base(c), { body }),
  update: (c, id, body) => http('PATCH', `${base(c)}/${id}`, { body }),
  remove: (c, id) => http('DELETE', `${base(c)}/${id}`),
  upload: async (file) => {
    if (USE_MOCK) return http('POST', '/files', { body: {} });
    const fd = new FormData(); fd.append('file', file);
    const res = await fetch(`${API_URL}/files`, { method: 'POST', credentials: 'include', body: fd });
    const j = await res.json().catch(() => ({})); if (!res.ok) throw new Error(j.errors?.[0]?.message || 'Upload failed'); return j;
  },
  users: () => http('GET', '/users', { params: { fields: '*,role.name', limit: -1 } }),
  roles: () => http('GET', '/roles', { params: { fields: 'id,name' } }),
  saveSingleton: (c, body) => http('PATCH', base(c), { body }),
  updateUser: (id, body) => http('PATCH', `/users/${id}`, { body }),
  createUser: (body) => http('POST', '/users', { body }),
  notifications: () => http('GET', '/notifications', { params: { sort: '-timestamp', limit: 20 } }),
  notify: (body) => http('POST', '/notifications', { body }),
  markRead: (id) => http('PATCH', `/notifications/${id}`, { body: { status: 'archived' } }),
  // ---- client-side workflow (no custom Directus endpoints). Permissions must be enforced by Directus policies.
  createMeasure: async (b) => {
    const year = new Date().getFullYear();
    const row = (await http('GET', '/items/lt_numbering', { params: { filter: { type: { _eq: b.type }, year: { _eq: year } }, limit: 1 } })).data[0];
    const n = (row?.last_no || 0) + 1;
    if (row) await http('PATCH', `/items/lt_numbering/${row.id}`, { body: { last_no: n } }); else await http('POST', '/items/lt_numbering', { body: { type: b.type, year, last_no: n } });
    return http('POST', '/items/lt_measures', { body: { ...b, status: 'draft', reference_no: `${PREFIX[b.type] || 'PRO'}-${year}-${String(n).padStart(4, '0')}` } });
  },
  advanceMeasure: async ({ m, to, remarks, user }) => {
    if (!nextSteps(m).includes(to)) throw new Error('Invalid status transition.');
    const today = new Date().toISOString().slice(0, 10);
    const updated = await http('PATCH', `/items/lt_measures/${m.id}`, { body: { status: to, ...(DATES[to] ? { [DATES[to]]: today } : {}) } });
    await http('POST', '/items/lt_measure_history', { body: { measure: m.id, from_status: m.status, to_status: to, action_label: to, remarks: remarks || null, acted_by: user.id, acted_at: new Date().toISOString() } });
    const watchers = (await http('GET', '/items/lt_watchlist', { params: { filter: { measure: { _eq: m.id } }, limit: -1 } }).catch(() => ({ data: [] }))).data.map((w) => w.user);
    const recips = [...new Set([m.author?.user, ...watchers].filter((x) => x && x !== user.id))];
    await Promise.all(recips.map((r) => http('POST', '/notifications', { body: { recipient: r, subject: 'Status changed', message: `${m.reference_no} moved to ${to.replace(/_/g, ' ')}.`, collection: 'lt_measures', item: m.id } }).catch(() => {})));
    return updated;
  },
};
export const fileUrl = (id) => (USE_MOCK ? mockPdfUrl() : `${API_URL}/assets/${id}`);
