import { API_URL, USE_MOCK } from '../config';
import { mockRequest, mockAssetUrl, registerMockFile } from './mock';
import { MOVEMENT_TARGET, nextSteps } from '../lib/workflow';

const qs = (params = {}) => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v != null && v !== '' && q.set(k, typeof v === 'object' ? JSON.stringify(v) : v));
  const s = q.toString();
  return s ? `?${s}` : '';
};

async function http(method, path, { body, params } = {}) {
  if (USE_MOCK) return mockRequest(method, path, { body, params });
  const res = await fetch(`${API_URL}${path}${qs(params)}`, {
    method,
    credentials: 'include',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return { data: null };
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.errors?.[0]?.message || res.statusText), { status: res.status });
  return json;
}

// directus_* system collections live outside /items
const base = (c) => (c.startsWith('directus_') ? `/${c.slice(9)}` : `/items/${c}`);
const DATES = {
  filed: 'date_filed',
  approved: 'date_approved',
  adopted: 'date_approved',
  transmitted: 'date_transmitted_mayor',
  signed: 'date_signed',
  sp_review: 'date_sp_transmitted',
  published: 'date_posted',
  effective: 'date_effective',
  deferred: 'date_deferred',
};
const PREFIX = { ordinance: 'ORD. NO.', resolution: 'RES. No.', proposal: 'PRO No.' };
const addDays = (d, n) => new Date(new Date(d).getTime() + n * 864e5).toISOString().slice(0, 10);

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
    if (USE_MOCK) {
      const res = await http('POST', '/files', { body: { filename_download: file?.name, type: file?.type } });
      if (file) registerMockFile(res.data.id, file);
      return res;
    }
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(`${API_URL}/files`, { method: 'POST', credentials: 'include', body: fd });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.errors?.[0]?.message || 'Upload failed');
    return j;
  },
  users: () => http('GET', '/users', { params: { fields: '*,role.name', limit: -1 } }),
  roles: () => http('GET', '/roles', { params: { fields: 'id,name' } }),
  saveSingleton: (c, body) => http('PATCH', base(c), { body }),
  updateUser: (id, body) => http('PATCH', `/users/${id}`, { body }),
  createUser: (body) => http('POST', '/users', { body }),
  notifications: (userId) => http('GET', '/notifications', { params: { filter: { _and: [{ recipient: { _eq: userId } }, { status: { _eq: 'inbox' } }] }, sort: '-timestamp', limit: 20 } }),
  notify: (body) => http('POST', '/notifications', { body }),
  markRead: (id) => http('PATCH', `/notifications/${id}`, { body: { status: 'archived' } }),
  logHistory: async ({ measure, status, action, remarks, user }) => {
    if (!measure) return null;
    let st = status;
    if (!st) {
      const m = (await http('GET', `/items/lt_measures/${measure}`, { params: { fields: 'status' } }).catch(() => ({ data: null }))).data;
      st = m?.status || 'draft';
    }
    return http('POST', '/items/lt_measure_history', {
      body: {
        measure,
        from_status: st,
        to_status: st,
        action_label: action || st,
        remarks: remarks || null,
        acted_by: user?.id || null,
        acted_at: new Date().toISOString(),
      },
    }).catch(() => null);
  },
  // ---- client-side workflow (no custom Directus endpoints). Permissions must be enforced by Directus policies.
  createMeasure: async (b, user) => {
    const year = new Date().getFullYear();
    const manualReference = String(b.reference_no || '').trim();
    let referenceNo = manualReference;
    if (!manualReference) {
      const row = (await http('GET', '/items/lt_numbering', { params: { filter: { type: { _eq: b.type }, year: { _eq: year } }, limit: 1 } })).data[0];
      const n = (row?.last_no || 0) + 1;
      if (row) await http('PATCH', `/items/lt_numbering/${row.id}`, { body: { last_no: n } });
      else await http('POST', '/items/lt_numbering', { body: { type: b.type, year, last_no: n } });
      referenceNo = b.type === 'resolution'
        ? `RES. No. ${year}-${String(n).padStart(2, '0')}`
        : b.type === 'ordinance'
          ? `ORD. NO. ${year}-${String(n).padStart(2, '0')}`
          : `${PREFIX[b.type] || 'PRO No.'} ${year}-${String(n).padStart(2, '0')}`;
    }
    const created = await http('POST', '/items/lt_measures', {
      body: { ...b, reference_no: referenceNo, status: 'draft' },
    });
    await api.logHistory({
      measure: created.data?.id,
      status: 'draft',
      action: 'Measure created',
      remarks: `Draft ${b.type || 'measure'} created (${created.data?.reference_no || ''})`.trim(),
      user,
    });
    return created;
  },
  advanceMeasure: async ({ m, to, remarks, user, logMovement = true, spFields }) => {
    if (!nextSteps(m).includes(to)) throw new Error('Invalid status transition.');
    const today = new Date().toISOString().slice(0, 10);
    const patch = {
      status: to,
      ...(DATES[to] ? { [DATES[to]]: today } : {}),
      ...(to === 'sp_review' ? { sp_review_due: addDays(today, 30) } : {}),
      ...(to === 'deferred' ? { deferred_from_status: m.status } : {}),
      ...(m.status === 'deferred' ? { deferred_from_status: null, date_deferred: null } : {}),
      ...(spFields || {}),
    };
    const updated = await http('PATCH', `/items/lt_measures/${m.id}`, { body: patch });
    await http('POST', '/items/lt_measure_history', {
      body: { measure: m.id, from_status: m.status, to_status: to, action_label: to, remarks: remarks || null, acted_by: user.id, acted_at: new Date().toISOString() },
    });
    if (logMovement && MOVEMENT_TARGET[to]) {
      const docs = (await http('GET', '/items/lt_documents', { params: { filter: { measure: { _eq: m.id } }, sort: '-document_date', limit: 1 } }).catch(() => ({ data: [] }))).data;
      const actor = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.email || 'Secretariat';
      await http('POST', '/items/lt_document_movements', {
        body: {
          measure: m.id,
          document: docs[0]?.id || null,
          from_unit: 'Office of the Sangguniang Bayan (Secretariat)',
          to_unit: MOVEMENT_TARGET[to],
          date_out: today,
          released_by: actor,
          remarks: remarks || `Auto-logged on transition to ${to.replace(/_/g, ' ')}`,
        },
      }).catch(() => {});
    }
    const watchers = (await http('GET', '/items/lt_watchlist', { params: { filter: { measure: { _eq: m.id } }, limit: -1 } }).catch(() => ({ data: [] }))).data.map((w) => w.user);
    const recips = [...new Set([m.author?.user, ...watchers].filter((x) => x && x !== user.id))];
    await Promise.all(recips.map((r) => http('POST', '/notifications', {
      body: { recipient: r, subject: 'Status changed', message: `${m.reference_no} moved to ${to.replace(/_/g, ' ')}.`, collection: 'lt_measures', item: m.id },
    }).catch(() => {})));
    return updated;
  },
};

export const fileUrl = (id) => {
  if (!id) return '';
  const fid = typeof id === 'object' ? id.id : id;
  return USE_MOCK ? mockAssetUrl(fid) : `${API_URL}/assets/${fid}`;
};

export const assetUrl = (id, params = {}) => {
  if (!id) return '';
  const fid = typeof id === 'object' ? id.id : id;
  if (USE_MOCK) return mockAssetUrl(fid, true);
  return `${API_URL}/assets/${fid}${qs(params)}`;
};
