// Offline sample data shaped like Directus 11 responses ({ data: ... }).
import { nextSteps } from '../lib/workflow';
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const ts = (n) => new Date(Date.now() + n * 864e5).toISOString();
let seq = 100; const uid = () => `mock-${++seq}`;

export const mockPdfUrl = (() => { let u; return () => u || (u = URL.createObjectURL(new Blob([`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 62>>stream
BT/F1 18 Tf 72 700 Td(Sample legislative document)Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R/Size 6>>
%%EOF`], { type: 'application/pdf' }))); })();

const roles = [['r1', 'Administrator'], ['r2', 'Secretariat'], ['r3', 'Presiding Officer'], ['r4', 'Member'], ['r5', 'Committee Chair'], ['r6', 'Auditor'], ['r7', 'Visitor']].map(([id, name]) => ({ id, name }));
const db = {
  users: [
    { id: 'u1', email: 'admin@sb.test', first_name: 'Ana', last_name: 'Admin', role: roles[0], status: 'active', password: 'demo1234' },
    { id: 'u2', email: 'secretariat@sb.test', first_name: 'Sam', last_name: 'Secretary', role: roles[1], status: 'active', password: 'demo1234' },
    { id: 'u3', email: 'vice@sb.test', first_name: 'Vic', last_name: 'Mayor', role: roles[2], status: 'active', password: 'demo1234' },
    { id: 'u4', email: 'member@sb.test', first_name: 'Maria', last_name: 'Santos', role: roles[3], status: 'active', password: 'demo1234' },
  ],
  members: [{ id: 'm1', full_name: 'Hon. Maria Santos', user: 'u4' }, { id: 'm2', full_name: 'Hon. Jose Reyes', user: 'u5' }, { id: 'm3', full_name: 'Hon. Liza Cruz', user: null }, { id: 'm4', full_name: 'Hon. Vic Mayor', user: 'u3', position: 'vice_mayor' }],
  measures: [
    { id: 'ms1', reference_no: 'ORD-2026-0012', type: 'ordinance', title: 'Single-Use Plastic Regulation Ordinance', summary: 'Regulates single-use plastics in public markets.', author: 'm1', status: 'second_reading', priority: 'high', date_filed: day(-60), target_date: day(20) },
    { id: 'ms2', reference_no: 'ORD-2026-0013', type: 'ordinance', title: 'Tourism Development Fee Ordinance', summary: 'Environmental fee for tourism sites.', author: 'm2', status: 'in_committee', priority: 'normal', date_filed: day(-45), target_date: day(-3) },
    { id: 'ms3', reference_no: 'RES-2026-0041', type: 'resolution', title: 'Resolution Commending Barangay Responders', summary: 'Commendation for typhoon response.', author: 'm1', status: 'under_review', priority: 'normal', date_filed: day(-5) },
    { id: 'ms4', reference_no: 'ORD-2026-0014', type: 'ordinance', title: 'Local Traffic Code Amendment', summary: 'Amends traffic penalties.', author: 'm3', status: 'approved', priority: 'urgent', date_filed: day(-90), date_approved: day(-7) },
    { id: 'ms5', reference_no: 'RES-2026-0042', type: 'resolution', title: 'Resolution Adopting the Annual Investment Plan', summary: '', author: 'm1', status: 'transmitted', priority: 'high', date_filed: day(-30) },
    { id: 'ms6', reference_no: 'ORD-2026-0015', type: 'ordinance', title: 'Barangay Health Workers Incentive Ordinance', summary: 'Monthly incentives for BHWs.', author: 'm1', status: 'draft', priority: 'normal', date_filed: null },
  ],
  history: [
    { id: 'h1', measure: 'ms1', from_status: 'first_reading', to_status: 'in_committee', acted_by: 'u2', acted_at: ts(-30), remarks: 'Referred to Committee on Environment' },
    { id: 'h2', measure: 'ms1', from_status: 'committee_report', to_status: 'second_reading', acted_by: 'u2', acted_at: ts(-6), remarks: '' },
  ],
  documents: [
    { id: 'd1', title: 'Draft Ordinance: Single-Use Plastics', doc_type: 'draft', measure: 'ms1', file: 'f1', version_no: 2, confidentiality: 'public', status: 'final', document_date: day(-40), extracted_text: 'Section 1. Title. This ordinance regulates single-use plastic bags, straws and sachets in public markets. Penalties: P1,000 for first offense.' },
    { id: 'd2', title: 'Committee Report: Plastics', doc_type: 'committee_report', measure: 'ms1', file: 'f2', version_no: 1, confidentiality: 'public', status: 'final', document_date: day(-8), extracted_text: 'The Committee on Environment recommends favorable action with amendments on the penalty schedule and the transition period.' },
    { id: 'd3', title: 'Draft: Tourism Development Fee', doc_type: 'draft', measure: 'ms2', file: 'f3', version_no: 1, confidentiality: 'public', status: 'draft', document_date: day(-44), extracted_text: 'An ordinance imposing an environmental fee on visitors to tourism sites to fund conservation and waste management.' },
  ],
  tasks: [
    { id: 't1', title: 'Circulate committee report on plastics', measure: 'ms1', assigned_user: 'u2', due_date: day(2), status: 'open' },
    { id: 't2', title: 'Tourism fee referral overdue', measure: 'ms2', assigned_user: 'u2', due_date: day(-3), status: 'open' },
    { id: 't3', title: 'Review draft BHW ordinance', measure: 'ms6', assigned_user: 'u4', due_date: day(5), status: 'open' },
  ],
  notifications: [
    { id: 'n1', subject: 'Referral overdue', message: 'Tourism Development Fee Ordinance is past its committee due date.', status: 'inbox', timestamp: ts(-0.2), collection: 'lt_measures', item: 'ms2' },
    { id: 'n2', subject: 'Status changed', message: 'ORD-2026-0012 moved to Second Reading.', status: 'inbox', timestamp: ts(-6), collection: 'lt_measures', item: 'ms1' },
  ],
};
Object.assign(db, {
  lt_committees: [{ id: 'c1', name: 'Committee on Environment', chair: 'm1', status: 'active' }, { id: 'c2', name: 'Committee on Finance', chair: 'm2', status: 'active' }],
  lt_sessions: [{ id: 's1', session_no: '45', type: 'regular', date: day(3), venue: 'SB Session Hall', presiding_officer: 'm2', status: 'scheduled' }],
  lt_barangays: [{ id: 'b1', name: 'Poblacion', punong_barangay: 'Pedro Dela Cruz' }, { id: 'b2', name: 'Astorga', punong_barangay: 'Rosa Lim' }],
  lt_barangay_submissions: [{ id: 'bs1', barangay: 'b1', submission_type: 'ordinance', reference_no: 'BRG-001', title: 'Barangay Curfew Ordinance', date_received: day(-20), review_due: day(10), status: 'under_review' }],
  lt_ngo_applications: [{ id: 'ng1', ngo_name: 'Green Mindanao Foundation', representative: 'L. Tan', date_applied: day(-14), status: 'under_review' }],
  lt_backup_logs: [{ id: 'bk1', run_at: ts(-1).slice(0, 16), type: 'database', status: 'success', location: '/backups/db.sql.gz', size_mb: 42 }],
  directus_activity: [{ id: 1, action: 'update', collection: 'lt_measures', item: 'ms1', timestamp: ts(-6) }, { id: 2, action: 'create', collection: 'lt_documents', item: 'd2', timestamp: ts(-8) }],
});
db.members.forEach((m) => Object.assign(m, { position: m.position || 'member', status: 'active' }));
Object.assign(db, {
  lt_referrals: [{ id: 'r1', measure: 'ms2', committee: 'c1', date_referred: day(-40), date_due: day(-3), recommendation: 'pending', status: 'overdue' }],
  lt_measure_readings: [{ id: 'rd1', measure: 'ms1', reading_no: 1, session: 's1', result: 'referred' }],
  lt_votes: [], lt_measure_relations: [], lt_attendance: [], lt_watchlist: [],
  lt_comments: [{ id: 'cm1', measure: 'ms1', author: 'u2', body: 'Check the penalty schedule with the Treasurer.', visibility: 'members' }],
  lt_agenda_items: [{ id: 'a1', session: 's1', order_no: 1, section: 'call_to_order', title: 'Call to order', result: 'pending' }, { id: 'a2', session: 's1', order_no: 2, section: 'roll_call', title: 'Roll call', result: 'pending' }, { id: 'a3', session: 's1', order_no: 3, section: 'second_reading', measure: 'ms1', result: 'pending' }, { id: 'a4', session: 's1', order_no: 4, section: 'new_business', title: 'Other matters', result: 'pending' }],
  lt_committee_members: [{ id: 'cmm1', committee: 'c1', member: 'm1', role: 'chair' }],
  lt_events: [{ id: 'e1', title: 'Public hearing: Plastics', event_type: 'hearing', start_at: ts(5).slice(0, 16), venue: 'Session Hall' }],
  lt_document_versions: [{ id: 'dv1', document: 'd1', version_no: 1, file: 'f0', uploaded_at: ts(-30) }],
  lt_settings: [{ id: 1, lgu_name: 'Municipality of Sta. Cruz', province: 'Davao del Sur', ref_format: '{TYPE}-{YYYY}-{SEQ4}', barangay_review_days: 30 }],
  lt_terms: [{ id: 't1x', name: '2025–2028', start_date: '2025-06-30', end_date: '2028-06-30', is_current: true }],
  lt_document_types: [{ id: 'dt1', name: 'Committee Report', code: 'committee_report', applies_to: 'ordinance', is_active: true }],
  lt_document_movements: [{ id: 'mv1', document: 'd1', from_unit: 'Secretariat', to_unit: 'Vice Mayor', date_out: day(-5), released_by: 'Sam' }],
});
for (let i = 1; i <= 55; i++) db.documents.push({ id: `h${i}`, title: `Historical Ordinance No. ${100 + i}`, doc_type: 'other', confidentiality: 'public', status: 'final', version_no: 1, file: 'f1', document_date: '1998-06-15', extracted_text: 'Historical record digitized from the archive.' });
db.members = [
  { id: 'm1', full_name: 'Hon. Maria Santos', user: 'u4' }, { id: 'm2', full_name: 'Hon. Jose Reyes', user: 'u5' }, { id: 'm3', full_name: 'Hon. Liza Cruz', user: null },
  { id: 'm4', full_name: 'Hon. Charlotte Fernandez Gallego', user: 'u3', position: 'vice_mayor' }, { id: 'm5', full_name: 'Hon. Ramon Dela Peña' }, { id: 'm6', full_name: 'Hon. Teresa Bautista' },
  { id: 'm7', full_name: 'Hon. Carlo Mendoza' }, { id: 'm8', full_name: 'Hon. Elena Ramos' }, { id: 'm9', full_name: 'Hon. Paolo Garcia' },
  { id: 'm10', full_name: 'Hon. Rina Lopez', position: 'ex_officio_abc' }, { id: 'm11', full_name: 'Hon. Marco Villanueva', position: 'ex_officio_sk' }, { id: 'm12', full_name: 'Michael Ryan D. Bajo', position: 'secretary' },
].map((m) => ({ position: 'member', status: 'active', ...m }));
db.lt_terms = [{ id: 't1', name: '2022–2025', start_date: '2022-06-30', end_date: '2025-06-30', is_current: false }, { id: 't2', name: '2025–2028', start_date: '2025-06-30', end_date: '2028-06-30', is_current: true }];
db.lt_member_terms = []; db.members.forEach((m) => { if (['m1', 'm2', 'm4', 'm5'].includes(m.id)) db.lt_member_terms.push({ id: `mt${m.id}a`, member: m.id, term: 't1', position: m.position }); db.lt_member_terms.push({ id: `mt${m.id}b`, member: m.id, term: 't2', position: m.position }); });
db.lt_committees = [['c1', 'Committee on Rules, Laws, Ordinances and Legal Matters', 'm1'], ['c2', 'Committee on Finance', 'm2'], ['c3', 'Committee on Health', 'm5'], ['c4', 'Committee on Social Services', 'm6'], ['c5', 'Committee on Planning and Local Development', 'm7'], ['c6', 'Committee on Infrastructure', 'm8'], ['c7', 'Committee on Environment', 'm9']].map(([id, name, chair]) => ({ id, name, chair, status: 'active' }));
db.lt_committee_members = []; db.lt_committees.forEach((c, i) => { db.lt_committee_members.push({ id: `cmm${i}a`, committee: c.id, member: c.chair, role: 'chair', term: 't2' }); ['m1', 'm2', 'm3', 'm5', 'm6', 'm7', 'm8', 'm9'].filter((x) => x !== c.chair).slice(i % 4, (i % 4) + 3).forEach((x, k) => db.lt_committee_members.push({ id: `cmm${i}b${k}`, committee: c.id, member: x, role: k === 0 ? 'vice_chair' : 'member', term: 't2' })); });
db.lt_sessions = [
  { id: 's1', session_no: '68', type: 'regular', date: day(3), start_time: '13:00:00', venue: 'Session Hall, Sangguniang Bayan, Escober Road, Zone III', presiding_officer: 'm4', status: 'scheduled', notice_date: day(-2) },
  { id: 's0', session_no: '67', type: 'regular', date: '2026-10-28', start_time: '13:00:00', venue: 'Session Hall, Sangguniang Bayan', presiding_officer: 'm4', status: 'completed' }];
db.lt_attendance = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9'].map((m, i) => ({ id: `at${i}`, session: 's0', member: m, status: m === 'm3' ? 'absent' : m === 'm7' ? 'late' : 'present' }));
const A = (n, section, extra = {}) => ({ id: `ai${n}`, session: 's1', order_no: n, section, result: 'pending', ...extra });
db.lt_agenda_items = [
  A(1, 'call_to_order'), A(2, 'prayer'), A(3, 'national_anthem'), A(4, 'provincial_hymn'), A(5, 'municipal_hymn'), A(6, 'councilors_creed'), A(7, 'roll_call'), A(8, 'approval_of_agenda'),
  A(9, 'approval_of_minutes', { title: 'Approval of the journal of proceedings and minutes of the previous session held last October 28, 2026.' }), A(10, 'privilege_hour'), A(11, 'question_hour'),
  A(12, 'first_reading', { title: 'Endorsement received November 25, 2026 and dated November 24, 2026 from the Municipal Planning and Development Coordinator, re: Barangay Annual Investment Program (BAIP) CY 2027 of Barangay Bato.' }),
  A(13, 'first_reading', { title: 'Endorsement received and dated November 25, 2026 from Mr. Robinson B. Panuda, Municipal Budget Officer, of the Supplemental Budget No. 2 CY 2026 of Barangay Bato, this municipality in the amount of ₱100,000.00.' }),
  A(14, 'committee_reports', { ref_no: 'Committee Report No. 196', source: 'by the joint Committee on Rules, Laws, Ordinances and Legal Matters; and Committee on Health', title: 'on re: Endorsement received October 21, 2026 and dated October 19, 2026 from Honorable Mayor Jose Nelson Z. Sala, Sr., of the request from the Municipal Health Office (MHO) for the passage of a resolution requesting the Department of Health (DOH) to deploy two (2) Physicians under the Doctor to the Barrios (DTTB) Program to the municipality.' }),
  A(15, 'committee_reports', { ref_no: 'Committee Report No. 197', source: 'by the joint Committee on Rules, Laws, Ordinances and Legal Matters; Committee on Finance and Committee on Social Services', title: 'on re: Endorsement received October 14, 2026 and dated October 7, 2026 from Honorable Mayor Jose Nelson Z. Sala, Sr., of the request from the Municipal Social Welfare and Development Office (MSWDO) thru the Municipal Treasury Office (MTO), for the passage of a resolution to Update an LGU dormant account under the LBP with Account Number 0332-1075-42, to be used for Social Pension Program, Supplemental Feeding Program and other community-based social services and welfare programs.' }),
  A(16, 'committee_reports', { ref_no: 'Committee Report No. 198', source: 'by the joint Committee on Planning and Local Development and Committee on Infrastructure', title: 'on re: Endorsement received November 9, 2026 and dated November 6, 2025 from Honorable Mayor Jose Nelson Z. Sala, Sr., MDC Chairperson, of MDC Resolution No. 26-14, s. 2026 re: Endorsing the Farm-to-Market Road Network Plan (FMRNP) for CY 2026-2028 of the Municipality of Sta. Cruz, Davao del Sur to the Sangguniang Bayan for approval.' }),
  A(17, 'urgent_matter', { title: '1st Endorsement received November 25, 2026 and dated November 24, 2026 from Honorable Mayor Jose Nelson Z. Sala, Sr., for adoption of MDC Resolution No. 26-15, series of 2026 re: Approving the Supplemental Annual Investment Program (SAIP) No. 4 CY 2026, amounting to ₱71,937,039.67 of the Municipality of Sta. Cruz, Davao del Sur.' }),
  A(18, 'announcement'), A(19, 'adjournment')];
db.users.push(
  { id: 'u5', email: 'chair@sb.test', first_name: 'Jose', last_name: 'Reyes', role: roles[4], status: 'active', password: 'demo1234' },
  { id: 'u6', email: 'auditor@sb.test', first_name: 'Ana', last_name: 'Auditor', role: roles[5], status: 'active', password: 'demo1234' },
  { id: 'u7', email: 'visitor@sb.test', first_name: 'Vera', last_name: 'Visitor', role: roles[6], status: 'active', password: 'demo1234' });
db.lt_comments.push({ id: 'cm2', session: 's1', author: 'u2', body: 'Agenda to be finalized two days before the session.', visibility: 'members' });
const err = (message, status) => Object.assign(new Error(message), { status });
const me = () => { const id = sessionStorage.getItem('mock_uid'); const u = db.users.find((x) => x.id === id); if (!u) throw err('Unauthorized', 401); return u; };
const strip = ({ password, ...u }) => u;
const expand = (c, r) => (c === 'lt_measures' ? { ...r, author: db.members.find((m) => m.id === r.author) || null } : c === 'lt_measure_history' ? { ...r, acted_by: strip(db.users.find((x) => x.id === r.acted_by) || {}) } : r);
const match = (r, f = {}) => Object.entries(f).every(([k, v]) => (v && typeof v === 'object' ? (v._eq === undefined || r[k] === v._eq) && (v._in === undefined || v._in.includes(r[k])) : r[k] === v));
const tableOf = { lt_measures: 'measures', lt_documents: 'documents', lt_tasks: 'tasks', lt_measure_history: 'history', lt_members: 'members' };
const parse = (p) => Object.fromEntries(Object.entries(p || {}).map(([k, v]) => [k, v]));

export async function mockRequest(method, path, { body, params } = {}) {
  await new Promise((r) => setTimeout(r, 120));
  const [, root, a, b] = path.split('/'); const p = parse(params);
  if (root === 'auth') {
    if (a === 'login') { const u = db.users.find((x) => x.email === body.email && x.password === body.password && x.status === 'active'); if (!u) throw err('Invalid user credentials.', 401); sessionStorage.setItem('mock_uid', u.id); }
    else sessionStorage.removeItem('mock_uid');
    return { data: null };
  }
  const u = me();
  if (root === 'users') {
    if (a === 'me') return { data: strip(u) };
    if (method === 'PATCH') { if (u.role.name !== 'Administrator') throw err('Forbidden', 403); const t = db.users.find((x) => x.id === a); if (!t) throw err('Not found', 404); const { role: rid, ...rest } = body; Object.assign(t, rest, rid ? { role: roles.find((r) => r.id === rid) } : {}); return { data: strip(t) }; }
    if (method === 'POST') {
      if (u.role.name !== 'Administrator') throw err('Forbidden', 403);
      if (db.users.some((x) => x.email === body.email)) throw err('Email already in use.', 400);
      const n = { id: uid(), status: 'active', ...body, role: roles.find((r) => r.id === body.role) }; db.users.push(n); return { data: strip(n) };
    }
    return { data: db.users.map(strip) };
  }
  if (root === 'activity') return { data: db.directus_activity };
  if (root === 'files') return { data: { id: uid() } };
  if (root === 'roles') return { data: roles };
  if (root === 'notifications') {
    if (method === 'PATCH') { Object.assign(db.notifications.find((n) => n.id === a), body); return { data: null }; }
    if (method === 'POST') { db.notifications.unshift({ id: uid(), status: 'inbox', timestamp: new Date().toISOString(), ...body }); return { data: null }; }
    return { data: db.notifications.filter((n) => n.status === 'inbox') };
  }
  if (root === 'lt-ask') {
    const words = body.question.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
    const hits = db.documents.filter((d) => words.some((w) => `${d.title} ${d.extracted_text}`.toLowerCase().includes(w)));
    return { data: { answer: hits.length ? `I found ${hits.length} relevant document(s). ${hits[0].extracted_text}` : 'No matching documents found.', sources: hits.map((d) => ({ id: d.id, title: d.title })) } };
  }
  const c = a, key = tableOf[c] || c; db[key] ||= [];
  if (c === 'lt_settings') { if (method === 'PATCH') Object.assign((db[key][0] ||= { id: 1 }), body); return { data: db[key][0] || {} }; }
  if (method === 'GET' && !b) {
    let rows = db[key].filter((r) => match(r, p.filter));
    if (p.search) { const s = String(p.search).toLowerCase(); rows = rows.filter((r) => Object.values(r).some((v) => typeof v === 'string' && v.toLowerCase().includes(s))); }
    const rn = u.role.name;
    if (c === 'lt_measures' && !['Administrator', 'Secretariat'].includes(rn)) rows = rows.filter((r) => r.status !== 'draft' || db.members.find((m) => m.id === r.author)?.user === u.id);
    if (c === 'lt_documents' && rn === 'Visitor') rows = rows.filter((r) => r.confidentiality === 'public');
    if (c === 'lt_documents' && ['Auditor', 'Member', 'Committee Chair'].includes(rn)) rows = rows.filter((r) => r.confidentiality !== 'restricted');
    if (rn === 'Visitor' && ['lt_comments', 'lt_referrals', 'lt_tasks', 'lt_members'].includes(c)) throw err('Forbidden', 403);
    if (p.sort) { const desc = String(p.sort).startsWith('-'); const f = String(p.sort).replace(/^-/, ''); rows = [...rows].sort((a, b) => { const x = a[f] ?? '', y = b[f] ?? ''; const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true }); return desc ? -c : c; }); }
    const total = rows.length; const lim = Number(p.limit); const off = p.offset ? Number(p.offset) : p.page && lim > 0 ? (Number(p.page) - 1) * lim : 0; if (lim > 0) rows = rows.slice(off, off + lim);
    return { data: rows.map((r) => expand(c, r)), meta: { filter_count: total, total_count: total } };
  }
  if (method === 'GET') { const r = db[key].find((x) => x.id === b); if (!r) throw err('Not found', 404); return { data: expand(c, r) }; }
  if (method === 'POST') { const r = { id: uid(), ...body }; if (c === 'lt_measures') { r.status = 'draft'; r.reference_no ||= `RES-2026-${db.measures.length + 20}`; } db[key].push(r); return { data: expand(c, r) }; }
  if (method === 'DELETE') { db[key] = db[key].filter((x) => x.id !== b); return { data: null }; }
  if (method === 'PATCH') { const r = db[key].find((x) => x.id === b); if (!r) throw err('Not found', 404); Object.assign(r, body); return { data: expand(c, r) }; }
  throw err('Unsupported', 400);
}
