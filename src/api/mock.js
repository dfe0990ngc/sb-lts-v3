// Offline sample data shaped like Directus 11 responses ({ data: ... }).
import { matchesAllKeywords } from '../lib/search';

const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const ts = (n) => new Date(Date.now() + n * 864e5).toISOString();
let seq = 100;
const uid = () => `mock-${++seq}`;

export const mockPdfUrl = (() => {
  let u;
  return () => u || (u = URL.createObjectURL(new Blob([`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 62>>stream
BT/F1 18 Tf 72 700 Td(Sample legislative document)Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R/Size 6>>
%%EOF`], { type: 'application/pdf' })));
})();

const mockFiles = new Map();
export function registerMockFile(id, file) {
  if (file) mockFiles.set(id, URL.createObjectURL(file));
}
export function mockAssetUrl(id, isImage = false) {
  if (!id) return '';
  if (mockFiles.has(id)) return mockFiles.get(id);
  return isImage ? '' : mockPdfUrl();
}

const roles = [
  ['r1', 'Administrator'], ['r2', 'Secretariat'], ['r3', 'Presiding Officer'],
  ['r4', 'Member'], ['r5', 'Committee Chair'], ['r6', 'Auditor'], ['r7', 'Visitor'],
].map(([id, name]) => ({ id, name }));

const db = {
  users: [
    { id: 'u1', email: 'admin@stacruz-sis.site', first_name: 'Ana', last_name: 'Admin', role: roles[0], status: 'active', password: 'demo1234' },
    { id: 'u2', email: 'secretariat@stacruz-sis.site', first_name: 'Michael Ryan', last_name: 'Bajo', role: roles[1], status: 'active', password: 'demo1234' },
    { id: 'u3', email: 'vice@stacruz-sis.site', first_name: 'Charlotte', last_name: 'Gallego', role: roles[2], status: 'active', password: 'demo1234' },
    { id: 'u4', email: 'member@stacruz-sis.site', first_name: 'Maria', last_name: 'Santos', role: roles[3], status: 'active', password: 'demo1234' },
    { id: 'u5', email: 'chair@stacruz-sis.site', first_name: 'Jose', last_name: 'Reyes', role: roles[3], status: 'active', password: 'demo1234' },
    { id: 'u6', email: 'auditor@stacruz-sis.site', first_name: 'Ana', last_name: 'Auditor', role: roles[5], status: 'active', password: 'demo1234' },
    { id: 'u7', email: 'visitor@stacruz-sis.site', first_name: 'Vera', last_name: 'Visitor', role: roles[6], status: 'active', password: 'demo1234' },
  ],
  members: [
    { id: 'm4', sort_order: 0, full_name: 'Hon. Charlotte Fernandez Gallego', user: 'u3', position: 'vice_mayor', salutation: "Ma'am", email: 'vice@stacruz-sis.site', avatar: null },
    { id: 'm1', sort_order: 1, full_name: 'Hon. Maria Santos', user: 'u4', position: 'member', salutation: "Ma'am", email: 'member@stacruz-sis.site', avatar: null },
    { id: 'm2', sort_order: 2, full_name: 'Hon. Jose Reyes', user: 'u5', position: 'member', salutation: 'Sir', email: 'chair@stacruz-sis.site', avatar: null },
    { id: 'm3', sort_order: 3, full_name: 'Hon. Liza Cruz', user: null, position: 'member', salutation: "Ma'am", avatar: null },
    { id: 'm5', sort_order: 4, full_name: 'Hon. Ramon Dela Peña', position: 'member', salutation: 'Sir', avatar: null },
    { id: 'm6', sort_order: 5, full_name: 'Hon. Teresa Bautista', position: 'member', salutation: "Ma'am", avatar: null },
    { id: 'm7', sort_order: 6, full_name: 'Hon. Carlo Mendoza', position: 'member', salutation: 'Sir', avatar: null },
    { id: 'm8', sort_order: 7, full_name: 'Hon. Elena Ramos', position: 'member', salutation: "Ma'am", avatar: null },
    { id: 'm9', sort_order: 8, full_name: 'Hon. Paolo Garcia', position: 'member', salutation: 'Sir', avatar: null },
    { id: 'm10', sort_order: 9, full_name: 'Hon. Rina Lopez', position: 'ex_officio_lnb', salutation: "Ma'am", avatar: null },
    { id: 'm11', sort_order: 10, full_name: 'Hon. Marco Villanueva', position: 'ex_officio_sk', salutation: 'Sir', avatar: null },
    { id: 'm12', sort_order: 999, full_name: 'Michael Ryan D. Bajo', user: 'u2', position: 'secretary', salutation: 'Sir', avatar: null },
  ].map((m) => ({ position: 'member', salutation: 'Sir', status: 'active', avatar: null, ...m })),
  measures: [
    { id: 'ms1', reference_no: 'ORD. NO. 2026-12', type: 'ordinance', title: 'Single-Use Plastic Regulation Ordinance', summary: 'Regulates single-use plastics in public markets.', author: 'm1', status: 'second_reading', priority: 'high', date_filed: day(-60), target_date: day(20) },
    { id: 'ms2', reference_no: 'ORD. NO. 2026-13', type: 'ordinance', title: 'Tourism Development Fee Ordinance', summary: 'Environmental fee for tourism sites.', author: 'm2', status: 'in_committee', priority: 'normal', date_filed: day(-45), target_date: day(-3) },
    { id: 'ms3', reference_no: 'RES. No. 2026-41', type: 'resolution', title: 'Resolution Commending Barangay Responders', summary: 'Commendation for typhoon response.', author: 'm1', status: 'under_review', priority: 'normal', date_filed: day(-5) },
    { id: 'ms4', reference_no: 'ORD. NO. 2026-14', type: 'ordinance', title: 'Local Traffic Code Amendment', summary: 'Amends traffic penalties and designated parking zones.', author: 'm3', status: 'sp_review', priority: 'urgent', date_filed: day(-90), date_approved: day(-14), date_transmitted_mayor: day(-12), date_signed: day(-9), date_sp_transmitted: day(-7), sp_review_due: day(23), sp_resolution_no: '' },
    { id: 'ms5', reference_no: 'RES. No. 2026-42', type: 'resolution', title: 'Resolution Adopting the Annual Investment Plan (AIP)', summary: 'Adopts the CY 2027 Municipal Annual Investment Program.', author: 'm1', status: 'adopted', priority: 'high', date_filed: day(-30), date_approved: day(-6) },
    { id: 'ms6', reference_no: 'ORD. NO. 2026-15', type: 'ordinance', title: 'Barangay Health Workers Incentive Ordinance', summary: 'Monthly incentives for BHWs.', author: 'm1', status: 'draft', priority: 'normal', date_filed: null },
    { id: 'ms7', reference_no: 'ORD. NO. 2026-16', type: 'ordinance', title: 'Ecological Solid Waste Management Support Ordinance', summary: 'Institutionalizes waste segregation and penalties in public areas.', author: 'm5', status: 'calendared', priority: 'normal', date_filed: day(-10), target_date: day(30) },
    { id: 'ms8', reference_no: 'ORD. NO. 2026-11', type: 'ordinance', title: 'Municipal Disaster Risk Reduction Fund Utilization Ordinance', summary: 'Guidelines for quick response fund deployment.', author: 'm7', status: 'committee_report', priority: 'high', date_filed: day(-52), target_date: day(12) },
    { id: 'ms9', reference_no: 'ORD. NO. 2026-09', type: 'ordinance', title: 'Public Market Stallholders Fair Leasing Code', summary: 'Updates stall rental schedules and renewal guidelines.', author: 'm2', status: 'effective', priority: 'normal', date_filed: day(-140), date_approved: day(-95), date_signed: day(-88), date_sp_transmitted: day(-85), date_sp_reviewed: day(-58), sp_resolution_no: 'SP Res. No. 2026-312', sp_action: 'Declared valid and operative', date_posted: day(-55), date_effective: day(-40) },
  ],
  history: [
    { id: 'h1', measure: 'ms1', from_status: 'first_reading', to_status: 'in_committee', acted_by: 'u2', acted_at: ts(-30), remarks: 'Referred to Committee on Environment' },
    { id: 'h2', measure: 'ms1', from_status: 'committee_report', to_status: 'second_reading', acted_by: 'u2', acted_at: ts(-6), remarks: '' },
    { id: 'h3', measure: 'ms4', from_status: 'transmitted', to_status: 'signed', acted_by: 'u2', acted_at: ts(-9), remarks: 'Signed by Municipal Mayor' },
    { id: 'h4', measure: 'ms4', from_status: 'signed', to_status: 'sp_review', acted_by: 'u2', acted_at: ts(-7), remarks: 'Forwarded to Sangguniang Panlalawigan of Davao del Sur within 3 days per RA 7160 Sec. 56' },
  ],
  documents: [
    { id: 'd1', title: 'Draft Ordinance: Single-Use Plastics', doc_type: 'draft', measure: 'ms1', file: 'f1', version_no: 2, confidentiality: 'public', status: 'final', document_date: day(-40), physical_location: 'Cabinet A · Folder 12', extracted_text: 'Section 1. Title. This ordinance regulates single-use plastic bags, straws and sachets in public markets. Penalties: P1,000 for first offense.' },
    { id: 'd2', title: 'Committee Report: Plastics Regulation', doc_type: 'committee_report', measure: 'ms1', file: 'f2', version_no: 1, confidentiality: 'public', status: 'final', document_date: day(-8), physical_location: 'Cabinet A · Folder 12', extracted_text: 'The Committee on Environment recommends favorable action with amendments on the penalty schedule and the transition period.' },
    { id: 'd3', title: 'Draft: Tourism Development Fee', doc_type: 'draft', measure: 'ms2', file: 'f3', version_no: 1, confidentiality: 'public', status: 'draft', document_date: day(-44), extracted_text: 'An ordinance imposing an environmental fee on visitors to tourism sites to fund conservation and waste management.' },
    { id: 'd4', title: 'Signed Ordinance: Local Traffic Code Amendment', doc_type: 'signed_ordinance', measure: 'ms4', author: 'm4', file: 'f4', version_no: 1, confidentiality: 'public', status: 'final', document_date: day(-9), physical_location: 'SP Transmittal Binder 2026', extracted_text: 'Approved and signed ordinance transmitted to the Sangguniang Panlalawigan of Davao del Sur for review.' },
    { id: 'd5', title: 'Committee Report: Disaster Risk Fund Ordinance', doc_type: 'committee_report', measure: 'ms8', file: 'f5', version_no: 1, confidentiality: 'public', status: 'final', document_date: day(-11), extracted_text: 'Joint Committee on Finance and Planning recommends approval on Second Reading.' },
    { id: 'd6', title: 'Draft: Ecological Solid Waste Support Ordinance', doc_type: 'draft', measure: 'ms7', file: 'f6', version_no: 1, confidentiality: 'public', status: 'final', document_date: day(-10), extracted_text: 'Support to Ecological Solid Waste Management and prescribing penalties for violation thereof.' },
  ],
  tasks: [
    { id: 't1', title: 'Follow up SP Review action for ORD-2026-0014', measure: 'ms4', assigned_user: 'u2', due_date: day(15), status: 'open' },
    { id: 't2', title: 'Tourism fee referral overdue', measure: 'ms2', assigned_user: 'u2', due_date: day(-3), status: 'open' },
    { id: 't3', title: 'Review draft BHW ordinance', measure: 'ms6', assigned_user: 'u4', due_date: day(5), status: 'open' },
  ],
  notifications: [
    { id: 'n1', subject: 'Referral overdue', message: 'Tourism Development Fee Ordinance is past its committee due date.', status: 'inbox', timestamp: ts(-0.2), collection: 'lt_measures', item: 'ms2' },
    { id: 'n2', subject: 'Transmitted to SP Review', message: 'ORD-2026-0014 forwarded to Sangguniang Panlalawigan for 30-day review.', status: 'inbox', timestamp: ts(-2), collection: 'lt_measures', item: 'ms4' },
  ],
};

db.notifications = db.notifications.flatMap((notification) => db.users.map((user) => ({ ...notification, id: `${notification.id}-${user.id}`, recipient: user.id })));

for (let i = 1; i <= 55; i++) {
  db.documents.push({ id: `h${i}`, title: `Historical Ordinance No. ${100 + i}`, doc_type: 'other', confidentiality: 'public', status: 'final', version_no: 1, file: 'f1', document_date: '1998-06-15', extracted_text: 'Historical record digitized from the archive.' });
}

Object.assign(db, {
  lt_terms: [
    { id: 't1', name: '2022–2025', start_date: '2022-06-30', end_date: '2025-06-30', is_current: false },
    { id: 't2', name: '2025–2028', start_date: '2025-06-30', end_date: '2028-06-30', is_current: true },
  ],
  lt_member_terms: [],
  lt_committees: [
    ['c1', 'Committee on Rules, Laws, Ordinances and Legal Matters', 'm1'],
    ['c2', 'Committee on Finance', 'm2'],
    ['c3', 'Committee on Health', 'm5'],
    ['c4', 'Committee on Social Services', 'm6'],
    ['c5', 'Committee on Planning and Local Development', 'm7'],
    ['c6', 'Committee on Infrastructure', 'm8'],
    ['c7', 'Committee on Environment', 'm9'],
  ].map(([id, name, chair]) => ({ id, name, chair, status: 'active' })),
  lt_committee_members: [],
  lt_sessions: [
    { id: 's1', session_no: '68', type: 'regular', date: day(1), start_time: '13:00:00', venue: 'Session Hall, Sangguniang Bayan, Escandor Road, Zone III, this municipality', presiding_officer: 'm4', status: 'agenda_published', notice_date: day(-1) },
    { id: 's0', session_no: '67', type: 'regular', date: '2026-10-28', start_time: '13:00:00', venue: 'Session Hall, Sangguniang Bayan', presiding_officer: 'm4', status: 'completed' },
  ],
  lt_attendance: ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9', 'm10', 'm11'].map((m, i) => ({ id: `at${i}`, session: 's0', member: m, status: m === 'm3' ? 'absent' : m === 'm7' ? 'late' : 'present' })),
  lt_barangays: [{ id: 'b1', name: 'Poblacion', punong_barangay: 'Pedro Dela Cruz' }, { id: 'b2', name: 'Bato', punong_barangay: 'Joseph P. Rebuyon' }, { id: 'b3', name: 'Astorga', punong_barangay: 'Rosa Lim' }],
  lt_barangay_submissions: [{ id: 'bs1', barangay: 'b2', submission_type: 'ordinance', reference_no: 'BRG-2026-02', title: 'Barangay Ordinance No. 02, s. 2026 ("Basura Ko, Sagot Ko")', date_received: day(-20), review_due: day(10), status: 'under_review' }],
  lt_ngo_applications: [{ id: 'ng1', ngo_name: 'Green Mindanao Foundation', representative: 'L. Tan', date_applied: day(-14), status: 'under_review' }],
  lt_backup_logs: [{ id: 'bk1', run_at: ts(-1).slice(0, 16), type: 'database', status: 'success', location: '/backups/db.sql.gz', size_mb: 42 }],
  directus_activity: [{ id: 1, action: 'update', collection: 'lt_measures', item: 'ms4', timestamp: ts(-7) }, { id: 2, action: 'create', collection: 'lt_documents', item: 'd4', timestamp: ts(-9) }],
  lt_referrals: [{ id: 'r1', measure: 'ms2', committee: 'c7', date_referred: day(-40), date_due: day(-3), recommendation: 'pending', status: 'overdue' }],
  lt_measure_readings: [
    { id: 'rd1', measure: 'ms1', reading_no: 1, session: 's0', result: 'referred' },
    { id: 'rd2', measure: 'ms1', reading_no: 2, session: 's0', result: 'passed' },
    { id: 'rd3', measure: 'ms8', reading_no: 1, session: 's0', result: 'referred' },
  ],
  lt_votes: [],
  lt_measure_relations: [],
  lt_watchlist: [],
  lt_comments: [
    { id: 'cm1', measure: 'ms1', author: 'u2', body: 'Check the penalty schedule with the Municipal Treasurer before 3rd reading.', visibility: 'members' },
    { id: 'cm2', session: 's1', author: 'u2', body: 'Agenda finalized and distributed to all SB Members.', visibility: 'members' },
  ],
  lt_events: [{ id: 'e1', title: 'Public hearing: Tourism Fee Ordinance', event_type: 'hearing', start_at: `${day(5)}T09:30`, end_at: `${day(5)}T11:30`, venue: 'Session Hall' }],
  lt_document_versions: [{ id: 'dv1', document: 'd1', version_no: 1, file: 'f0', uploaded_at: ts(-30) }],
  lt_document_types: [
    { id: 'dt1', name: 'Committee Report', code: 'committee_report', applies_to: 'ordinance', is_active: true },
    { id: 'dt2', name: 'Signed Ordinance', code: 'signed_ordinance', applies_to: 'ordinance', is_active: true },
    { id: 'dt3', name: 'Signed Resolution', code: 'signed_resolution', applies_to: 'resolution', is_active: true },
    { id: 'dt4', name: 'SP Review Resolution', code: 'sp_review_action', applies_to: 'resolution', is_active: true },
  ],
  lt_document_movements: [
    { id: 'mv1', measure: 'ms1', document: 'd1', from_unit: 'Office of the Sangguniang Bayan (Secretariat)', to_unit: 'SB Committee', date_out: day(-30), date_received: day(-29), released_by: 'Michael Ryan D. Bajo', received_by: 'Committee on Environment', remarks: 'Referred for committee hearing' },
    { id: 'mv2', measure: 'ms4', document: 'd4', from_unit: 'Office of the Sangguniang Bayan (Secretariat)', to_unit: 'Office of the Municipal Mayor', date_out: day(-12), date_received: day(-11), released_by: 'Michael Ryan D. Bajo', received_by: 'Mayor Records Desk', remarks: 'Transmitted for executive approval' },
    { id: 'mv3', measure: 'ms4', document: 'd4', from_unit: 'Office of the Sangguniang Bayan (Secretariat)', to_unit: 'Sangguniang Panlalawigan (SP)', date_out: day(-7), date_received: null, released_by: 'Michael Ryan D. Bajo', received_by: '', remarks: 'Forwarded for 30-day SP Review per RA 7160 Sec. 56' },
  ],
  lt_numbering: [
    { id: 'nb1', type: 'ordinance', year: 2026, last_no: 16 },
    { id: 'nb2', type: 'resolution', year: 2026, last_no: 42 },
  ],
});

db.members.forEach((m) => {
  if (['m1', 'm2', 'm4', 'm5'].includes(m.id)) db.lt_member_terms.push({ id: `mt${m.id}a`, member: m.id, term: 't1', position: m.position });
  db.lt_member_terms.push({ id: `mt${m.id}b`, member: m.id, term: 't2', position: m.position });
});

db.lt_committees.forEach((c, i) => {
  db.lt_committee_members.push({ id: `cmm${i}a`, committee: c.id, member: c.chair, role: 'chair', term: 't2' });
  ['m1', 'm2', 'm3', 'm5', 'm6', 'm7', 'm8', 'm9']
    .filter((x) => x !== c.chair)
    .slice(i % 4, (i % 4) + 3)
    .forEach((x, k) => db.lt_committee_members.push({ id: `cmm${i}b${k}`, committee: c.id, member: x, role: k === 0 ? 'vice_chair' : 'member', term: 't2' }));
});

const A = (n, section, extra = {}) => ({ id: `ai${n}`, session: 's1', order_no: n, section, result: 'pending', ...extra });
db.lt_agenda_items = [
  A(1, 'call_to_order'), A(2, 'prayer'), A(3, 'national_anthem'), A(4, 'provincial_hymn'), A(5, 'municipal_hymn'), A(6, 'councilors_creed'), A(7, 'roll_call'), A(8, 'approval_of_agenda'),
  A(9, 'approval_of_minutes', { title: 'Approval of the journal of proceedings and minutes of the previous sessions held last October 28, 2026.' }),
  A(10, 'privilege_hour'), A(11, 'question_hour'),
  A(12, 'first_reading', { measure: 'ms7', title: 'Endorsement received and dated November 6, 2026 from Punong Barangay Joseph P. Rebuyon of Bato, re: Ecological Solid Waste Management Support Ordinance.' }),
  A(13, 'first_reading', { title: 'Endorsement received and dated November 25, 2026 from Mr. Robinson B. Panuda, Municipal Budget Officer, of the Supplemental Budget No. 2 CY 2026 of Barangay Bato, this municipality in the amount of ₱100,000.00.' }),
  A(14, 'committee_reports', { measure: 'ms2', ref_no: 'Committee Report No. 196', source: 'by the Committee on Environment', title: 'on re: Tourism Development Fee Ordinance imposing an environmental fee on visitors to tourism sites.' }),
  A(15, 'committee_reports', { ref_no: 'Committee Report No. 197', source: 'by the joint Committee on Rules, Laws, Ordinances and Legal Matters; Committee on Finance and Committee on Social Services', title: 'on re: Request from MSWDO thru MTO to update LGU dormant account under LBP Account No. 0332-1075-42 for Social Pension and Supplemental Feeding Programs.' }),
  A(16, 'second_reading', { measure: 'ms8', title: 'Municipal Disaster Risk Reduction Fund Utilization Ordinance' }),
  A(17, 'third_reading', { measure: 'ms1', title: 'Single-Use Plastic Regulation Ordinance' }),
  A(18, 'urgent_matter', { title: '1st Endorsement from Honorable Mayor Jose Nelson Z. Sala, Sr., for adoption of MDC Resolution No. 26-15, s. 2026 re: Approving Supplemental AIP No. 4 CY 2026 amounting to ₱71,937,039.67.' }),
  A(19, 'announcement'), A(20, 'adjournment'),
];

const err = (message, status) => Object.assign(new Error(message), { status });
const me = () => { const id = sessionStorage.getItem('mock_uid'); const u = db.users.find((x) => x.id === id); if (!u) throw err('Unauthorized', 401); return u; };
const strip = ({ password, ...u }) => u;

const expand = (c, r) => {
  if (c === 'lt_measures') return { ...r, author: db.members.find((m) => m.id === r.author) || null };
  if (c === 'lt_attendance') return { ...r, member: db.members.find((m) => m.id === r.member) || null };
  if (c === 'lt_measure_history') return { ...r, acted_by: strip(db.users.find((x) => x.id === r.acted_by) || {}) };
  if (c === 'lt_documents') return { ...r, measure_obj: db.measures.find((m) => m.id === r.measure) || null };
  if (c === 'lt_document_movements') return { ...r, measure_obj: db.measures.find((m) => m.id === r.measure) || null, document_obj: db.documents.find((d) => d.id === r.document) || null };
  if (c === 'lt_barangay_submissions') return { ...r, barangay_obj: db.lt_barangays.find((b) => b.id === r.barangay) || null };
  return r;
};

const getPath = (obj, path) => path.split('.').reduce((acc, k) => (acc == null ? undefined : acc[k]), obj);

// Supports Directus 11 filter syntax: _and, _or, _eq, _neq, _in, _icontains, _contains, _gte, _lte
function matchFilter(r, f) {
  if (!f || typeof f !== 'object') return true;
  if (Array.isArray(f._and)) return f._and.every((sub) => matchFilter(r, sub));
  if (Array.isArray(f._or)) return f._or.some((sub) => matchFilter(r, sub));
  return Object.entries(f).every(([k, v]) => {
    if (k === '_and' || k === '_or') return true;
    const val = getPath(r, k);
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if ('_eq' in v) return (typeof val === 'object' && val !== null ? val.id : val) === v._eq;
      if ('_neq' in v) return (typeof val === 'object' && val !== null ? val.id : val) !== v._neq;
      if ('_in' in v) return v._in.includes(typeof val === 'object' && val !== null ? val.id : val);
      if ('_icontains' in v) return val != null && String(val).toLowerCase().includes(String(v._icontains).toLowerCase());
      if ('_contains' in v) return val != null && String(val).includes(String(v._contains));
      if ('_gte' in v) return val != null && String(val) >= String(v._gte);
      if ('_lte' in v) return val != null && String(val) <= String(v._lte);
      return matchFilter(val || {}, v);
    }
    return val === v;
  });
}

const tableOf = { lt_measures: 'measures', lt_documents: 'documents', lt_tasks: 'tasks', lt_measure_history: 'history', lt_members: 'members' };
const parse = (p) => Object.fromEntries(Object.entries(p || {}).map(([k, v]) => [k, v]));

export async function mockRequest(method, path, { body, params } = {}) {
  await new Promise((r) => setTimeout(r, 70));
  const [, root, a, b] = path.split('/');
  const p = parse(params);
  if (root === 'auth') {
    if (a === 'login') {
      const u = db.users.find((x) => x.email === body.email && x.password === body.password && x.status === 'active');
      if (!u) throw err('Invalid user credentials.', 401);
      sessionStorage.setItem('mock_uid', u.id);
    } else sessionStorage.removeItem('mock_uid');
    return { data: null };
  }
  const u = me();
  if (root === 'users') {
    if (a === 'me') return { data: strip(u) };
    if (method === 'PATCH') {
      if (u.role.name !== 'Administrator') throw err('Forbidden', 403);
      const t = db.users.find((x) => x.id === a);
      if (!t) throw err('Not found', 404);
      const { role: rid, ...rest } = body;
      Object.assign(t, rest, rid ? { role: roles.find((r) => r.id === rid) } : {});
      return { data: strip(t) };
    }
    if (method === 'POST') {
      if (u.role.name !== 'Administrator') throw err('Forbidden', 403);
      if (db.users.some((x) => x.email === body.email)) throw err('Email already in use.', 400);
      const n = { id: uid(), status: 'active', ...body, role: roles.find((r) => r.id === body.role) };
      db.users.push(n);
      return { data: strip(n) };
    }
    return { data: db.users.map(strip) };
  }
  if (root === 'activity') return { data: db.directus_activity };
  if (root === 'files') return { data: { id: uid() } };
  if (root === 'roles') return { data: roles };
  if (root === 'notifications') {
    if (method === 'PATCH') {
      const notification = db.notifications.find((n) => n.id === a && n.recipient === u.id);
      if (!notification) throw err('Not found', 404);
      Object.assign(notification, body);
      return { data: null };
    }
    if (method === 'POST') { db.notifications.unshift({ id: uid(), status: 'inbox', timestamp: new Date().toISOString(), ...body }); return { data: null }; }
    return { data: db.notifications.filter((n) => n.recipient === u.id && n.status === 'inbox') };
  }
  if (root === 'lt-ask') {
    const hits = db.documents.filter((d) => matchesAllKeywords(d, body.question));
    return { data: { answer: hits.length ? `I found ${hits.length} relevant document(s). ${hits[0].extracted_text}` : 'No matching documents found.', sources: hits.map((d) => ({ id: d.id, title: d.title })) } };
  }
  const c = a;
  const key = tableOf[c] || c;
  db[key] ||= [];
  if (c === 'lt_settings') {
    if (method === 'PATCH') Object.assign((db[key][0] ||= { id: 1 }), body);
    return { data: db[key][0] || {} };
  }
  if (method === 'GET' && !b) {
    let rows = db[key].map((r) => expand(c, r)).filter((r) => matchFilter(r, p.filter));
    if (p.search) {
      rows = rows.filter((r) => matchesAllKeywords(r, p.search));
    }
    const rn = u.role.name;
    if (c === 'lt_measures' && !['Administrator', 'Secretariat'].includes(rn)) {
      rows = rows.filter((r) => r.status !== 'draft' || db.members.find((m) => m.id === r.author?.id)?.user === u.id);
    }
    if (c === 'lt_documents' && rn === 'Visitor') rows = rows.filter((r) => r.confidentiality === 'public');
    if (c === 'lt_documents' && ['Auditor', 'Member', 'Committee Chair'].includes(rn)) rows = rows.filter((r) => r.confidentiality !== 'restricted');
    if (rn === 'Visitor' && ['lt_comments', 'lt_referrals', 'lt_tasks', 'lt_members', 'lt_document_movements'].includes(c)) throw err('Forbidden', 403);
    if (p.sort) {
      const desc = String(p.sort).startsWith('-');
      const f = String(p.sort).replace(/^-/, '');
      rows = [...rows].sort((x, y) => {
        const rawX = getPath(x, f);
        const rawY = getPath(y, f);
        const vx = typeof rawX === 'object' && rawX !== null ? (rawX.id ?? '') : (rawX ?? '');
        const vy = typeof rawY === 'object' && rawY !== null ? (rawY.id ?? '') : (rawY ?? '');
        const cmp = typeof vx === 'number' && typeof vy === 'number' ? vx - vy : String(vx).localeCompare(String(vy), undefined, { numeric: true });
        return desc ? -cmp : cmp;
      });
    }
    const total = rows.length;
    const lim = Number(p.limit);
    const off = p.offset ? Number(p.offset) : p.page && lim > 0 ? (Number(p.page) - 1) * lim : 0;
    if (lim > 0) rows = rows.slice(off, off + lim);
    return { data: rows, meta: { filter_count: total, total_count: total } };
  }
  if (method === 'GET') {
    const r = db[key].find((x) => x.id === b);
    if (!r) throw err('Not found', 404);
    return { data: expand(c, r) };
  }
  if (method === 'POST') {
    const r = { id: uid(), ...body };
    if (c === 'lt_measures') {
      r.status = 'draft';
      r.reference_no ||= r.type === 'resolution'
        ? `RES. No. 2026-${String(db.measures.length + 20).padStart(2, '0')}`
        : `ORD. NO. 2026-${String(db.measures.length + 20).padStart(2, '0')}`;
    }
    db[key].push(r);
    return { data: expand(c, r) };
  }
  if (method === 'DELETE') {
    if (c === 'lt_agenda_items') {
      db[key].forEach((item) => {
        if ((typeof item.parent_item === 'object' ? item.parent_item?.id : item.parent_item) === b) item.parent_item = null;
      });
    }
    db[key] = db[key].filter((x) => x.id !== b);
    return { data: null };
  }
  if (method === 'PATCH') {
    const r = db[key].find((x) => x.id === b);
    if (!r) throw err('Not found', 404);
    Object.assign(r, body);
    return { data: expand(c, r) };
  }
  throw err('Unsupported', 400);
}
