import { api } from '../api/client';
import { pdfText } from './pdfText';
import { SECTIONS } from './agendaSections';
import * as C from '../components/cards';
// Add a feature = add an entry here. Routes, nav and CRUD screens are generated from it.
const S = ['administrator', 'secretariat'];
const ALL = ['administrator', 'secretariat', 'presiding_officer', 'member', 'committee_chair', 'auditor', 'visitor'];
const INT = ALL.filter((r) => r !== 'visitor'); // internal users: everyone except Visitor
const CM = ['administrator', 'secretariat', 'presiding_officer', 'member', 'committee_chair'];
const A = ['administrator'];
const staffCrud = { view: ALL, create: S, update: S, delete: S };
const internalCrud = { ...staffCrud, view: INT };
const addDays = (d, n) => (d ? new Date(new Date(d).getTime() + n * 864e5).toISOString().slice(0, 10) : null);
const sel = (key, label, options, extra) => ({ key, label, type: 'select', options, ...extra });
const rel = (key, label, collection, field, extra) => ({ key, label, type: 'rel', rel: { collection, label: field, sub: extra?.sub ?? (collection === 'lt_measures' ? 'title' : undefined) }, ...extra });

const PARENTS = ['measure', 'session', 'committee', 'barangay_submission', 'ngo_application'];
const num = (k) => (b) => ({ ...b, [k]: b[k] == null ? null : Number(b[k]) });
// Single source of truth for every attachment (measures, sessions, committees, barangay, NGO). Measure attachments are always public.
const AGENDA = { collection: 'lt_agenda_items', sort: 'order_no', roles: staffCrud, beforeSave: (b) => ({ ...b, order_no: b.order_no == null ? null : Number(b.order_no) }), fields: [
  rel('session', 'Session', 'lt_sessions', 'session_no', { required: true }), { key: 'order_no', label: 'No.', type: 'number', required: true },
  sel('section', 'Section', SECTIONS.map((s) => s.key), { required: true }), { key: 'ref_no', label: 'Reference' }, { key: 'source', label: 'By / from', list: false }, { key: 'title', label: 'Details', type: 'textarea' },
  rel('measure', 'Measure', 'lt_measures', 'reference_no'), sel('result', 'Result', ['pending', 'approved', 'referred', 'deferred', 'noted', 'withdrawn'], { default: 'pending' }), { key: 'remarks', label: 'Remarks', list: false }] };
const POS = ['vice_mayor', 'member', 'ex_officio_abc', 'ex_officio_sk', 'secretary'];
export const DOC = { title: 'Documents', collection: 'lt_documents', sort: '-document_date', fileField: 'file', roles: { view: ALL, create: S, update: S, delete: S },
  onFile: async (file) => ({ extracted_text: await pdfText(file) }),
  beforeSave: async (b, old, user) => {
    const m = { ...old, ...b };
    if (!m.measure && m.confidentiality === 'public') b.confidentiality = 'internal'; // only measure attachments are public
    if (m.measure) b.confidentiality = 'public';
    if (!old) b.version_no = 1;
    else if (b.file && b.file !== old.file) { await api.create('lt_document_versions', { document: old.id, version_no: old.version_no || 1, file: old.file, uploaded_by: user.id, uploaded_at: new Date().toISOString() }); b.version_no = (old.version_no || 1) + 1; }
    return { ...b, is_current: true };
  },
  fields: [
    { key: 'title', label: 'Title', required: true }, sel('doc_type', 'Type', ['draft', 'committee_report', 'signed_copy', 'minutes', 'agenda', 'other'], { required: true }),
    rel('measure', 'Measure', 'lt_measures', 'reference_no'), rel('session', 'Session', 'lt_sessions', 'session_no', { list: false }), rel('committee', 'Committee', 'lt_committees', 'name', { list: false }),
    rel('barangay_submission', 'Barangay submission', 'lt_barangay_submissions', 'title', { list: false }), rel('ngo_application', 'NGO application', 'lt_ngo_applications', 'ngo_name', { list: false }),
    sel('confidentiality', 'Confidentiality', ['public', 'internal', 'restricted'], { default: 'internal' }), sel('status', 'Status', ['draft', 'final'], { default: 'draft' }),
    { key: 'document_date', label: 'Document date', type: 'date' }, { key: 'physical_location', label: 'Physical location (cabinet/shelf)', list: false }, { key: 'file', label: 'PDF file (new upload creates a new version)', type: 'file' }] };

export const RESOURCES = [
  { path: '/members', title: 'Members', collection: 'lt_members', sort: 'full_name', roles: internalCrud, titleOf: (r) => r.full_name, card: C.MemberCard, enrich: C.enrichMembers, insights: C.MembersInsight, insight: C.MemberInsight, parts: [{ cfg: 'memberTerms', key: 'member' }, { cfg: 'committeeMembers', key: 'member' }, { cfg: 'authored', key: 'author' }], fields: [
    { key: 'full_name', label: 'Full name', required: true }, sel('position', 'Current position', POS, { required: true }),
    { key: 'email', label: 'Email', type: 'email' }, { key: 'phone', label: 'Phone', list: false }, rel('user', 'User account (links login to this member)', 'directus_users', 'email', { list: false }), sel('status', 'Status', ['active', 'inactive'], { default: 'active' })] },
  { path: '/committees', title: 'Committees', collection: 'lt_committees', sort: 'name', roles: staffCrud, titleOf: (r) => r.name, card: C.CommitteeCard, enrich: C.enrichCommittees, insights: C.CommitteesInsight, insight: C.CommitteeInsight, parts: [{ cfg: 'committeeMembers', key: 'committee' }, { cfg: 'referrals', key: 'committee' }, { cfg: 'documents', key: 'committee' }, { cfg: 'comments', key: 'committee' }], fields: [
    { key: 'name', label: 'Name', required: true }, rel('chair', 'Chair', 'lt_members', 'full_name'), rel('vice_chair', 'Vice chair', 'lt_members', 'full_name'),
    { key: 'description', label: 'Description', type: 'textarea', list: false }, sel('status', 'Status', ['active', 'inactive'], { default: 'active' })] },
  { path: '/sessions', title: 'Sessions', collection: 'lt_sessions', sort: '-date', roles: staffCrud, titleOf: (r) => `${String(r.type || 'regular').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())} Session ${r.session_no}`, card: C.SessionCard, enrich: C.enrichSessions, insights: C.SessionsInsight, live: true, flow: 'session', parts: [{ cfg: 'agenda', key: 'session', custom: 'agenda' }, { cfg: 'attendance', key: 'session' }, { cfg: 'documents', key: 'session' }, { cfg: 'comments', key: 'session' }], fields: [
    { key: 'session_no', label: 'Session no.', required: true }, sel('type', 'Type', ['regular', 'special', 'inaugural', 'public_hearing'], { required: true }),
    { key: 'date', label: 'Date', type: 'date', required: true }, { key: 'start_time', label: 'Start time', type: 'time' }, { key: 'venue', label: 'Venue' }, { key: 'notice_date', label: 'Notice dated', type: 'date', list: false }, rel('presiding_officer', 'Presiding officer', 'lt_members', 'full_name'),
    sel('status', 'Status', ['scheduled', 'agenda_published', 'ongoing', 'completed', 'cancelled'], { default: 'scheduled' }), rel('minutes_document', 'Approved minutes (document)', 'lt_documents', 'title', { list: false }), { key: 'remarks', label: 'Remarks', type: 'textarea', list: false }] },
  { path: '/tasks', title: 'Pending Actions', collection: 'lt_tasks', sort: 'due_date',
    scope: (u, r) => (S.includes(r) ? undefined : { assigned_user: { _eq: u.id } }), defaults: (u) => ({ assigned_user: u.id }),
    roles: { view: [...S, 'member', 'committee_chair'], create: [...S, 'member', 'committee_chair'], update: [...S, 'member', 'committee_chair'], delete: S }, fields: [
      { key: 'title', label: 'Task', required: true }, rel('measure', 'Measure', 'lt_measures', 'reference_no'), { key: 'due_date', label: 'Due', type: 'date' },
      sel('status', 'Status', ['open', 'done', 'cancelled'], { default: 'open' })] },
  { path: '/documents/manage', ...DOC, title: 'Manage Documents', roles: { ...DOC.roles, view: S } },
  { path: '/events', title: 'Events & Hearings', collection: 'lt_events', sort: 'start_at', roles: internalCrud, fields: [{ key: 'title', label: 'Title', required: true }, sel('event_type', 'Type', ['hearing', 'committee_meeting', 'deadline', 'other']), { key: 'start_at', label: 'Starts', type: 'datetime-local', required: true }, { key: 'end_at', label: 'Ends', type: 'datetime-local', list: false }, { key: 'venue', label: 'Venue' }, rel('committee', 'Committee', 'lt_committees', 'name', { list: false })] },
  { path: '/barangays', title: 'Barangays', collection: 'lt_barangays', sort: 'name', roles: internalCrud, fields: [
    { key: 'name', label: 'Barangay', required: true }, { key: 'punong_barangay', label: 'Punong Barangay' }, { key: 'contact', label: 'Contact' }] },
  { path: '/barangay-review', title: 'Barangay Review', collection: 'lt_barangay_submissions', sort: 'review_due', roles: internalCrud,
    beforeSave: (b) => ({ ...b, review_due: addDays(b.date_received, 30) }), fields: [
      rel('barangay', 'Barangay', 'lt_barangays', 'name', { required: true }), sel('submission_type', 'Type', ['ordinance', 'resolution', 'budget', 'other']),
      { key: 'reference_no', label: 'Reference' }, { key: 'title', label: 'Title', required: true }, { key: 'date_received', label: 'Received', type: 'date', required: true },
      { key: 'review_due', label: 'Review due', type: 'date', form: false }, sel('status', 'Status', ['received', 'under_review', 'returned', 'reviewed', 'operative', 'disapproved'], { default: 'received' }),
      { key: 'outcome_remarks', label: 'Outcome', type: 'textarea', list: false }] },
  { path: '/ngo', title: 'NGO Accreditation', collection: 'lt_ngo_applications', sort: '-date_applied', roles: internalCrud, fields: [
    { key: 'ngo_name', label: 'NGO', required: true }, { key: 'representative', label: 'Representative' }, { key: 'date_applied', label: 'Applied', type: 'date' },
    sel('status', 'Status', ['received', 'under_review', 'approved', 'denied', 'expired'], { default: 'received' }), { key: 'accreditation_no', label: 'Accreditation no.', list: false }, { key: 'valid_until', label: 'Valid until', type: 'date' }] },
  { path: '/backups', title: 'Backup Log', collection: 'lt_backup_logs', sort: '-run_at', roles: { view: ['administrator', 'auditor'], create: ['administrator'], update: ['administrator'], delete: ['administrator'] }, fields: [
    { key: 'run_at', label: 'Run at', type: 'datetime-local', required: true }, sel('type', 'Type', ['database', 'files']), sel('status', 'Status', ['success', 'failed']),
    { key: 'location', label: 'Location' }, { key: 'size_mb', label: 'Size (MB)', type: 'number' }, { key: 'notes', label: 'Notes', list: false }] },
  { path: '/audit', title: 'Audit Trail', collection: 'directus_activity', sort: '-timestamp', readOnly: true, roles: { view: [...S, 'presiding_officer', 'auditor'] }, fields: [
    { key: 'timestamp', label: 'When', type: 'datetime-local' }, { key: 'action', label: 'Action' }, { key: 'collection', label: 'Collection' }, { key: 'item', label: 'Item' }] },
  { path: '/agenda', hidden: true, title: 'Agenda Items', ...AGENDA, titleOf: (r) => r.title || (r.section || '').replace(/_/g, ' '), parts: [{ cfg: 'comments', key: 'agenda_item' }] },
  { path: '/terms', title: 'Terms', collection: 'lt_terms', sort: '-start_date', roles: internalCrud, titleOf: (r) => `Term ${r.name}`, parts: [{ cfg: 'memberTerms', key: 'term' }, { cfg: 'committeeMembers', key: 'term' }], fields: [{ key: 'name', label: 'Name', required: true }, { key: 'start_date', label: 'Start', type: 'date', required: true }, { key: 'end_date', label: 'End', type: 'date', required: true }, { key: 'is_current', label: 'Current term', type: 'checkbox' }] },
  { path: '/admin/document-types', title: 'Document Types', collection: 'lt_document_types', sort: 'name', roles: { view: A, create: A, update: A, delete: A }, fields: [{ key: 'name', label: 'Name', required: true }, { key: 'code', label: 'Code', required: true }, sel('applies_to', 'Applies to', ['ordinance', 'resolution', 'session', 'barangay', 'ngo', 'general']), { key: 'is_active', label: 'Active', type: 'checkbox', default: true }] },
];

const R3 = ['1', '2', '3'];
const bump = (k) => num(k);
// Embeddable tables (used by detail pages via `parent`)
export const PARTS = {
  documents: DOC,
  referrals: { title: 'Committee Referrals', collection: 'lt_referrals', sort: 'date_due', roles: { view: INT, create: S, update: [...S, 'committee_chair'], delete: S }, transform: (rows) => rows.map((r) => (r.status === 'open' && r.date_due < new Date().toISOString().slice(0, 10) ? { ...r, status: 'overdue' } : r)), fields: [
    rel('measure', 'Measure', 'lt_measures', 'reference_no', { required: true }), rel('committee', 'Committee', 'lt_committees', 'name', { required: true }), { key: 'date_referred', label: 'Referred', type: 'date', required: true }, { key: 'date_due', label: 'Due', type: 'date', required: true },
    { key: 'date_hearing', label: 'Hearing', type: 'date', list: false }, { key: 'date_reported', label: 'Reported', type: 'date', list: false }, rel('report_document', 'Committee report (document)', 'lt_documents', 'title', { list: false }),
    sel('recommendation', 'Recommendation', ['pending', 'favorable', 'unfavorable', 'with_amendments', 'deferred'], { default: 'pending' }), sel('status', 'Status', ['open', 'reported', 'overdue', 'closed'], { default: 'open' }), { key: 'remarks', label: 'Remarks', type: 'textarea', list: false }] },
  readings: { title: 'Readings', collection: 'lt_measure_readings', sort: 'reading_no', roles: staffCrud, beforeSave: bump('reading_no'), fields: [
    sel('reading_no', 'Reading', R3, { required: true }), rel('session', 'Session', 'lt_sessions', 'session_no', { required: true }), sel('result', 'Result', ['passed', 'referred', 'deferred', 'amended'], { required: true }), { key: 'remarks', label: 'Remarks' }] },
  votes: { title: 'Votes', collection: 'lt_votes', sort: 'reading_no', roles: staffCrud, beforeSave: bump('reading_no'),
    summary: (rows) => ['yea', 'nay', 'abstain', 'absent'].map((v) => `${v[0].toUpperCase()}${v.slice(1)} ${rows.filter((r) => r.vote === v).length}`).join(' · '), fields: [
    rel('session', 'Session', 'lt_sessions', 'session_no', { required: true }), sel('reading_no', 'Reading', R3, { required: true }), rel('member', 'Member', 'lt_members', 'full_name', { required: true }), sel('vote', 'Vote', ['yea', 'nay', 'abstain', 'absent'], { required: true })] },
  relations: { title: 'Related Measures', collection: 'lt_measure_relations', roles: staffCrud, fields: [
    rel('related_measure', 'Related measure', 'lt_measures', 'reference_no', { required: true }), sel('relation', 'Relation', ['amends', 'repeals', 'supersedes', 'implements', 'related'], { required: true })] },
  comments: { title: 'Comments', collection: 'lt_comments', sort: 'date_created', defaults: (u) => ({ author: u.id }),
    scope: (u, r) => (S.includes(r) ? undefined : { visibility: { _in: ['members'] } }), roles: { view: INT, create: CM, update: CM, delete: CM }, rowCan: (a, r, u, role) => S.includes(role) || (r.author?.id ?? r.author) === u.id, fields: [
    { key: 'body', label: 'Comment', type: 'textarea', required: true }, sel('visibility', 'Visible to', ['internal', 'members', 'secretariat'], { default: 'members' }), rel('author', 'Author', 'directus_users', 'first_name', { form: false })] },
  agenda: { ...AGENDA, title: 'Agenda (Order of Business)', path: '/agenda', parts: [] }, // parts makes each row link to its detail page (comments)
  attendance: { title: 'Attendance', collection: 'lt_attendance', roles: internalCrud, fields: [
    rel('member', 'Member', 'lt_members', 'full_name', { required: true }), sel('status', 'Status', ['present', 'absent', 'excused', 'late'], { default: 'present' }), { key: 'remarks', label: 'Remarks' }] },
  committeeMembers: { title: 'Committee Memberships', collection: 'lt_committee_members', roles: staffCrud, fields: [
    rel('committee', 'Committee', 'lt_committees', 'name', { required: true }), rel('member', 'Member', 'lt_members', 'full_name', { required: true }), sel('role', 'Role', ['chair', 'vice_chair', 'member'], { default: 'member' }), rel('term', 'Term', 'lt_terms', 'name')] },
  memberTerms: { title: 'Terms Served & Positions', collection: 'lt_member_terms', sort: '-term', roles: internalCrud, fields: [
    rel('member', 'Member', 'lt_members', 'full_name', { required: true }), rel('term', 'Term', 'lt_terms', 'name', { required: true }), sel('position', 'Position in this term', POS, { required: true }), { key: 'remarks', label: 'Remarks', list: false }] },
  authored: { title: 'Authored Measures', collection: 'lt_measures', readOnly: true, roles: { view: ALL }, fields: [{ key: 'reference_no', label: 'Ref #' }, { key: 'title', label: 'Title' }, { key: 'status', label: 'Status' }] },
  movements: { title: 'Document Movement Log', collection: 'lt_document_movements', sort: '-date_out', roles: internalCrud, fields: [
    { key: 'from_unit', label: 'From', required: true }, { key: 'to_unit', label: 'To', required: true }, { key: 'date_out', label: 'Date out', type: 'date', required: true }, { key: 'date_received', label: 'Date received', type: 'date' },
    { key: 'released_by', label: 'Released by' }, { key: 'received_by', label: 'Received by' }, { key: 'remarks', label: 'Remarks', list: false }] },
};

// Headings for list pages: [breadcrumb group, one-line explanation]
const META = {
  '/members': ['Records', 'Members, their terms served and positions. Link each login here so members can author measures.'], '/committees': ['Operations', 'Committee composition, referrals and documents.'],
  '/sessions': ['Operations', 'Plan a session, build its Order of Business, publish it, then run it live.'], '/tasks': ['Operations', 'Follow-ups assigned to people or committees.'],
  '/documents/manage': ['Records', 'Every attachment is stored once here and linked to its measure, session or committee.'], '/barangays': ['Records', 'Barangays and their Punong Barangays.'],
  '/barangay-review': ['Operations', 'Barangay submissions under review, with their due dates.'], '/ngo': ['Operations', 'NGO accreditation applications and renewals.'], '/events': ['Operations', 'Hearings, committee meetings and deadlines. They appear on the calendar.'],
  '/terms': ['Records', 'Legislative terms.'], '/backups': ['Administration', 'Database and file backup runs.'], '/audit': ['Administration', 'Who changed what, and when.'], '/admin/document-types': ['Administration', 'Document categories used across the system.'],
};
RESOURCES.forEach((r) => { const m = META[r.path]; if (m) [r.group, r.desc] = m; });
