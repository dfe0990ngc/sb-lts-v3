import { api } from '../api/client';
import { pdfText } from './pdfText';
import { SECTIONS } from './agendaSections';
import { nextSteps } from './workflow';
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

const num = (k) => (b) => ({ ...b, [k]: b[k] == null ? null : Number(b[k]) });
// Single source of truth for every attachment (measures, sessions, committees, barangay, NGO). Measure attachments are always public.
const AGENDA = {
  collection: 'lt_agenda_items',
  sort: 'order_no',
  roles: staffCrud,
  searchFields: ['section', 'ref_no', 'source', 'title', 'remarks', 'measure.reference_no', 'measure.title'],
  beforeSave: (b) => ({ ...b, order_no: b.order_no == null ? null : Number(b.order_no) }),
  fields: [
    rel('session', 'Session', 'lt_sessions', 'session_no', { required: true }),
    { key: 'order_no', label: 'Order no.', type: 'number', required: true },
    sel('section', 'Section', SECTIONS.map((s) => s.key), { required: true }),
    { key: 'ref_no', label: 'Reference' },
    { key: 'source', label: 'By / from', list: false },
    { key: 'title', label: 'Details', type: 'textarea', full: true },
    rel('measure', 'Measure', 'lt_measures', 'reference_no', { full: true }),
    sel('result', 'Result', ['pending', 'approved', 'disapproved', 'referred', 'deferred', 'noted', 'withdrawn'], { default: 'pending' }),
    { key: 'remarks', label: 'Remarks', type: 'textarea', list: false, full: true },
  ],
};
const POS = ['vice_mayor', 'member', 'ex_officio_lnb', 'ex_officio_ipmr', 'ex_officio_sk', 'secretary'];
export const DOC = {
  title: 'Documents',
  collection: 'lt_documents',
  sort: '-document_date',
  fileField: 'file',
  searchFields: ['title', 'extracted_text', 'doc_type', 'document_author', 'physical_location', 'tags', 'author.full_name', 'measure.reference_no', 'measure.title'],
  roles: { view: ALL, create: S, update: S, delete: S },
  onFile: async (file) => ({ extracted_text: await pdfText(file) }),
  beforeSave: async (b, old, user) => {
    const m = { ...old, ...b };
    const authorId = typeof m.author === 'object' ? m.author?.id : m.author;
    if (authorId) {
      const author = await api.item('lt_members', authorId, { fields: 'id,full_name' });
      b.document_author = author.data.full_name;
    }
    if (!m.measure && m.confidentiality === 'public') b.confidentiality = 'internal'; // only measure attachments are public
    if (m.measure) b.confidentiality = 'public';
    if (!old) b.version_no = 1;
    else if (b.file && b.file !== old.file) {
      await api.create('lt_document_versions', { document: old.id, version_no: old.version_no || 1, file: old.file, uploaded_by: user.id, uploaded_at: new Date().toISOString() });
      b.version_no = (old.version_no || 1) + 1;
    }
    return { ...b, is_current: true };
  },
  afterSave: async (saved, { id, body, old, user }) => {
    const mid = saved?.measure?.id ?? saved?.measure ?? body?.measure ?? old?.measure?.id ?? old?.measure;
    if (!mid) return;
    const docType = saved?.doc_type ?? body?.doc_type ?? old?.doc_type;
    const title = saved?.title ?? body?.title ?? old?.title ?? 'Document';
    const prevFile = old?.file?.id ?? old?.file;
    const nextFile = saved?.file?.id ?? saved?.file ?? body?.file;
    const action = !id
      ? (docType === 'committee_report' ? 'Committee report attached' : ['signed_copy', 'signed_ordinance', 'signed_resolution'].includes(docType) ? 'Signed copy uploaded' : 'Document attached')
      : (nextFile && nextFile !== prevFile ? 'New document version uploaded' : null);
    if (!action) return;
    await api.logHistory({
      measure: mid,
      action,
      remarks: `${String(docType || 'document').replace(/_/g, ' ')}: ${title}`,
      user,
    });
  },
  fields: [
    { key: 'title', label: 'Document title', required: true, full: true },
    sel('doc_type', 'Type', ['draft', 'committee_report', 'signed_ordinance', 'signed_resolution', 'signed_copy', 'sp_review_action', 'minutes', 'agenda', 'other'], { required: true }),
    sel('confidentiality', 'Access level', ['public', 'internal', 'restricted'], { default: 'internal' }),
    rel('measure', 'Measure', 'lt_measures', 'reference_no'),
    rel('author', 'Author', 'lt_members', 'full_name', { list: false, hint: 'For archived or uploaded measures' }),
    { key: 'document_author', label: 'Document author', list: false },
    rel('session', 'Session', 'lt_sessions', 'session_no', { list: false }),
    rel('committee', 'Committee', 'lt_committees', 'name', { list: false }),
    rel('barangay_submission', 'Barangay submission', 'lt_barangay_submissions', 'title', { list: false }),
    rel('ngo_application', 'NGO application', 'lt_ngo_applications', 'ngo_name', { list: false }),
    sel('status', 'Status', ['draft', 'final'], { default: 'draft' }),
    { key: 'document_date', label: 'Document date', type: 'date' },
    { key: 'physical_location', label: 'Physical location', hint: 'Cabinet, folder, or shelf reference', list: false },
    { key: 'file', label: 'PDF file', hint: 'Uploading a new PDF automatically archives the previous version', type: 'file', full: true, list: false },
    { key: 'tags', label: 'Tags', hint: 'Comma-separated tags for grouping (e.g. budget, zoning, report)', list: false },
  ],
};

const MOVEMENTS = {
  title: 'Document Movement Logs',
  collection: 'lt_document_movements',
  sort: '-date_out',
  searchFields: ['from_unit', 'to_unit', 'released_by', 'received_by', 'remarks', 'measure.reference_no', 'measure.title', 'document.title'],
  roles: internalCrud,
  afterSave: async (saved, { id, body, old, user }) => {
    const mid = saved?.measure?.id ?? saved?.measure ?? body?.measure ?? old?.measure?.id ?? old?.measure;
    if (!mid) return;
    const fromU = saved?.from_unit ?? body?.from_unit ?? old?.from_unit;
    const toU = saved?.to_unit ?? body?.to_unit ?? old?.to_unit;
    const recDate = saved?.date_received ?? body?.date_received;
    const rem = saved?.remarks ?? body?.remarks;
    const isRecv = !!id && !!recDate && !old?.date_received;
    if (id && !isRecv) return;
    await api.logHistory({
      measure: mid,
      action: isRecv ? 'Document received' : 'Document released',
      remarks: `${fromU || 'Office'} → ${toU || 'Office'}${rem ? ` (${rem})` : ''}`,
      user,
    });
  },
  fields: [
    rel('measure', 'Measure', 'lt_measures', 'reference_no'),
    rel('document', 'Document', 'lt_documents', 'title'),
    { key: 'from_unit', label: 'From unit', required: true, hint: 'Office releasing the physical or official copy' },
    { key: 'to_unit', label: 'To unit', required: true, hint: 'Receiving office (Committee, Mayor, SP, Archive)' },
    { key: 'date_out', label: 'Date released', type: 'date', required: true },
    { key: 'date_received', label: 'Date received', type: 'date' },
    { key: 'released_by', label: 'Released by' },
    { key: 'received_by', label: 'Received by' },
    { key: 'remarks', label: 'Remarks', type: 'textarea', list: false, full: true },
  ],
};

export const RESOURCES = [
  {
    path: '/members', title: 'Members', collection: 'lt_members', sort: 'sort_order', roles: internalCrud, titleOf: (r) => r.full_name,
    searchFields: ['full_name', 'position', 'email', 'phone'],
    card: C.MemberCard, enrich: C.enrichMembers, insights: C.MembersInsight, insight: C.MemberInsight,
    parts: [{ cfg: 'memberTerms', key: 'member' }, { cfg: 'committeeMembers', key: 'member' }, { cfg: 'authored', key: 'author' }],
    fields: [
      { key: 'avatar', label: 'Member photo / avatar', type: 'image', list: false, full: true, hint: 'Uploaded to Directus 11 Files (PNG, JPG, WebP)' },
      { key: 'full_name', label: 'Full name', required: true, full: true },
      sel('position', 'Current position', POS, { required: true }),
      { key: 'sort_order', label: 'Election / call order', type: 'number', required: true, default: 999, min: 0, list: true, hint: 'Lower numbers appear first.' },
      sel('salutation', 'Notice salutation', ['Sir', "Ma'am", "Ma'am/Sir"], { default: 'Sir', list: false, hint: 'Used on printable Notice of Session letters' }),
      { key: 'email', label: 'Email', type: 'email' },
      { key: 'phone', label: 'Phone', list: false },
      rel('user', 'Linked user account', 'directus_users', 'email', { list: false, hint: 'Required for members to submit measures' }),
      sel('status', 'Status', ['active', 'inactive'], { default: 'active' }),
    ],
  },
  {
    path: '/committees', title: 'Committees', collection: 'lt_committees', sort: 'name', roles: staffCrud, titleOf: (r) => r.name,
    searchFields: ['name', 'description', 'chair.full_name', 'vice_chair.full_name'],
    card: C.CommitteeCard, enrich: C.enrichCommittees, insights: C.CommitteesInsight, insight: C.CommitteeInsight,
    parts: [{ cfg: 'committeeMembers', key: 'committee' }, { cfg: 'referrals', key: 'committee' }, { cfg: 'documents', key: 'committee' }, { cfg: 'comments', key: 'committee' }],
    fields: [
      { key: 'name', label: 'Committee name', required: true, full: true },
      rel('chair', 'Chairperson', 'lt_members', 'full_name'),
      rel('vice_chair', 'Vice chairperson', 'lt_members', 'full_name'),
      { key: 'description', label: 'Jurisdiction / description', type: 'textarea', list: false, full: true },
      sel('status', 'Status', ['active', 'inactive'], { default: 'active' }),
    ],
  },
  {
    path: '/sessions', title: 'Sessions', collection: 'lt_sessions', sort: '-date', roles: staffCrud,
    searchFields: ['session_no', 'type', 'venue', 'remarks', 'presiding_officer.full_name'],
    titleOf: (r) => `${String(r.type || 'regular').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())} Session ${r.session_no}`,
    card: C.SessionCard, enrich: C.enrichSessions, insights: C.SessionsInsight, live: true, flow: 'session',
    parts: [{ cfg: 'agenda', key: 'session', custom: 'agenda' }, { cfg: 'attendance', key: 'session' }, { cfg: 'documents', key: 'session' }, { cfg: 'comments', key: 'session' }],
    fields: [
      { key: 'session_no', label: 'Session no.', required: true },
      sel('type', 'Session type', ['regular', 'special', 'inaugural', 'public_hearing'], { required: true }),
      { key: 'date', label: 'Session date', type: 'date', required: true },
      { key: 'start_time', label: 'Start time', type: 'time' },
      { key: 'venue', label: 'Venue', full: true },
      { key: 'notice_date', label: 'Notice date', type: 'date', list: false },
      rel('presiding_officer', 'Presiding officer', 'lt_members', 'full_name'),
      sel('status', 'Status', ['scheduled', 'agenda_published', 'ongoing', 'completed', 'cancelled'], { default: 'scheduled' }),
      rel('minutes_document', 'Approved minutes document', 'lt_documents', 'title', { list: false, full: true }),
      { key: 'remarks', label: 'Remarks', type: 'textarea', list: false, full: true },
    ],
  },
  {
    path: '/movements', ...MOVEMENTS,
  },
  {
    path: '/tasks', title: 'Pending Actions', collection: 'lt_tasks', sort: 'due_date',
    searchFields: ['title', 'status', 'measure.reference_no', 'measure.title'],
    scope: (u, r) => (S.includes(r) ? undefined : { assigned_user: { _eq: u.id } }), defaults: (u) => ({ assigned_user: u.id }),
    roles: { view: [...S, 'member', 'committee_chair'], create: [...S, 'member', 'committee_chair'], update: [...S, 'member', 'committee_chair'], delete: S },
    fields: [
      { key: 'title', label: 'Task description', required: true, full: true },
      rel('measure', 'Measure', 'lt_measures', 'reference_no'),
      { key: 'due_date', label: 'Due date', type: 'date' },
      sel('status', 'Status', ['open', 'done', 'cancelled'], { default: 'open' }),
    ],
  },
  { path: '/documents/manage', ...DOC, title: 'Manage Documents', roles: { ...DOC.roles, view: S } },
  {
    path: '/events', title: 'Events & Hearings', collection: 'lt_events', sort: 'start_at', roles: internalCrud,
    searchFields: ['title', 'event_type', 'venue', 'committee.name'],
    fields: [
      { key: 'title', label: 'Event title', required: true, full: true },
      sel('event_type', 'Type', ['hearing', 'committee_meeting', 'deadline', 'other']),
      { key: 'start_at', label: 'Starts', type: 'datetime-local', required: true },
      { key: 'end_at', label: 'Ends', type: 'datetime-local', list: false },
      { key: 'venue', label: 'Venue' },
      rel('committee', 'Committee', 'lt_committees', 'name', { list: false }),
    ],
  },
  {
    path: '/barangays', title: 'Barangays', collection: 'lt_barangays', sort: 'name', roles: internalCrud,
    searchFields: ['name', 'punong_barangay', 'contact'],
    fields: [{ key: 'name', label: 'Barangay', required: true }, { key: 'punong_barangay', label: 'Punong Barangay' }, { key: 'contact', label: 'Contact', full: true }],
  },
  {
    path: '/barangay-review', title: 'Barangay Review', collection: 'lt_barangay_submissions', sort: 'review_due', roles: internalCrud,
    searchFields: ['reference_no', 'title', 'submission_type', 'status', 'outcome_remarks', 'barangay.name'],
    beforeSave: (b) => ({ ...b, review_due: addDays(b.date_received, 30) }),
    fields: [
      rel('barangay', 'Barangay', 'lt_barangays', 'name', { required: true }),
      sel('submission_type', 'Type', ['ordinance', 'resolution', 'budget', 'other']),
      { key: 'reference_no', label: 'Reference no.' },
      { key: 'title', label: 'Title', required: true, full: true },
      { key: 'date_received', label: 'Date received', type: 'date', required: true },
      { key: 'review_due', label: '30-day review due', type: 'date', form: false },
      sel('status', 'Status', ['received', 'under_review', 'returned', 'reviewed', 'operative', 'disapproved'], { default: 'received' }),
      { key: 'outcome_remarks', label: 'Outcome remarks', type: 'textarea', list: false, full: true },
    ],
  },
  {
    path: '/ngo', title: 'NGO Accreditation', collection: 'lt_ngo_applications', sort: '-date_applied', roles: internalCrud,
    searchFields: ['ngo_name', 'representative', 'accreditation_no', 'status'],
    fields: [
      { key: 'ngo_name', label: 'NGO / CSO name', required: true, full: true },
      { key: 'representative', label: 'Representative' },
      { key: 'date_applied', label: 'Date applied', type: 'date' },
      sel('status', 'Status', ['received', 'under_review', 'approved', 'denied', 'expired'], { default: 'received' }),
      { key: 'accreditation_no', label: 'Accreditation no.', list: false },
      { key: 'valid_until', label: 'Valid until', type: 'date' },
    ],
  },
  {
    path: '/backups', title: 'Backup Log', collection: 'lt_backup_logs', sort: '-run_at',
    searchFields: ['type', 'status', 'location', 'notes'],
    roles: { view: ['administrator', 'auditor'], create: ['administrator'], update: ['administrator'], delete: ['administrator'] },
    fields: [
      { key: 'run_at', label: 'Run at', type: 'datetime-local', required: true },
      sel('type', 'Type', ['database', 'files']),
      sel('status', 'Status', ['success', 'failed']),
      { key: 'location', label: 'Location', full: true },
      { key: 'size_mb', label: 'Size (MB)', type: 'number' },
      { key: 'notes', label: 'Notes', type: 'textarea', list: false, full: true },
    ],
  },
  {
    path: '/audit', title: 'Audit Trail', collection: 'directus_activity', sort: '-timestamp', readOnly: true,
    searchFields: ['action', 'collection', 'item'],
    roles: { view: [...S, 'presiding_officer', 'auditor'] },
    fields: [{ key: 'timestamp', label: 'When', type: 'datetime-local' }, { key: 'action', label: 'Action' }, { key: 'collection', label: 'Collection' }, { key: 'item', label: 'Item' }],
  },
  { path: '/agenda', hidden: true, title: 'Agenda Items', ...AGENDA, titleOf: (r) => r.title || (r.section || '').replace(/_/g, ' '), parts: [{ cfg: 'comments', key: 'agenda_item' }] },
  {
    path: '/terms', title: 'Terms', collection: 'lt_terms', sort: '-start_date', roles: internalCrud, titleOf: (r) => `Term ${r.name}`,
    searchFields: ['name'],
    parts: [{ cfg: 'memberTerms', key: 'term' }, { cfg: 'committeeMembers', key: 'term' }],
    fields: [
      { key: 'name', label: 'Term name', required: true, full: true },
      { key: 'start_date', label: 'Start date', type: 'date', required: true },
      { key: 'end_date', label: 'End date', type: 'date', required: true },
      { key: 'is_current', label: 'Current active term', type: 'checkbox' },
    ],
  },
  {
    path: '/admin/document-types', title: 'Document Types', collection: 'lt_document_types', sort: 'name',
    searchFields: ['name', 'code', 'applies_to'],
    roles: { view: A, create: A, update: A, delete: A },
    fields: [
      { key: 'name', label: 'Name', required: true },
      { key: 'code', label: 'Code', required: true },
      sel('applies_to', 'Applies to', ['ordinance', 'resolution', 'session', 'barangay', 'ngo', 'general']),
      { key: 'is_active', label: 'Active', type: 'checkbox', default: true },
    ],
  },
];

const R3 = ['1', '2', '3'];
const bump = (k) => num(k);
// Embeddable tables (used by detail pages via `parent`)
export const PARTS = {
  documents: DOC,
  referrals: {
    title: 'Committee Referrals', collection: 'lt_referrals', sort: 'date_due',
    roles: { view: INT, create: S, update: [...S, 'member', 'committee_chair'], delete: S },
    transform: (rows) => rows.map((r) => (r.status === 'open' && r.date_due < new Date().toISOString().slice(0, 10) ? { ...r, status: 'overdue' } : r)),
    afterSave: async (saved, { id, body, old, user }) => {
      const mid = saved?.measure?.id ?? saved?.measure ?? body?.measure ?? old?.measure?.id ?? old?.measure;
      if (!mid) return;
      const reportDocId = saved?.report_document?.id ?? saved?.report_document ?? body?.report_document;
      if (reportDocId) {
        const doc = (await api.item('lt_documents', reportDocId, { fields: 'id,measure,doc_type' }).catch(() => ({ data: null }))).data;
        if (doc && !(doc.measure?.id ?? doc.measure)) {
          await api.update('lt_documents', reportDocId, { measure: mid, confidentiality: 'public' }).catch(() => {});
        }
      }
      const m = (await api.item('lt_measures', mid, { fields: '*,author.full_name,author.user' }).catch(() => ({ data: null }))).data;
      if (!m) return;
      if (!id && nextSteps(m).includes('in_committee')) {
        await api.advanceMeasure({
          m,
          to: 'in_committee',
          remarks: body?.remarks || saved?.remarks || `Referred to committee (due ${body?.date_due || saved?.date_due || 'TBA'})`,
          user,
          logMovement: true,
        }).catch(() => {});
        return;
      }
      const rec = saved?.recommendation ?? body?.recommendation;
      const st = saved?.status ?? body?.status;
      const hadReport = !!(old?.report_document?.id ?? old?.report_document);
      const action = !id
        ? 'Committee referral created'
        : reportDocId && !hadReport
          ? 'Committee report linked'
          : st === 'reported'
            ? 'Committee report filed'
            : 'Committee referral updated';
      await api.logHistory({
        measure: mid,
        status: m.status,
        action,
        remarks: [st && `Status: ${st}`, rec && rec !== 'pending' && `Recommendation: ${rec.replace(/_/g, ' ')}`, saved?.remarks ?? body?.remarks].filter(Boolean).join(' · '),
        user,
      });
    },
    fields: [
      rel('measure', 'Measure', 'lt_measures', 'reference_no', { required: true }),
      rel('committee', 'Committee', 'lt_committees', 'name', { required: true }),
      { key: 'date_referred', label: 'Referred', type: 'date', required: true },
      { key: 'date_due', label: 'Due', type: 'date', required: true },
      { key: 'date_hearing', label: 'Hearing', type: 'date', list: false },
      { key: 'date_reported', label: 'Reported', type: 'date', list: false },
      rel('report_document', 'Committee report (document)', 'lt_documents', 'title', { list: false, full: true, hint: 'Select an uploaded committee report PDF, or upload directly from the Measure Overview / Documents tab.' }),
      sel('recommendation', 'Recommendation', ['pending', 'favorable', 'unfavorable', 'with_amendments', 'deferred'], { default: 'pending' }),
      sel('status', 'Status', ['open', 'reported', 'overdue', 'closed'], { default: 'open' }),
      { key: 'remarks', label: 'Remarks', type: 'textarea', list: false, full: true },
    ],
  },
  readings: {
    title: 'Readings', collection: 'lt_measure_readings', sort: 'reading_no', roles: staffCrud, beforeSave: bump('reading_no'),
    afterSave: async (saved, { id, body, old, user }) => {
      const mid = saved?.measure?.id ?? saved?.measure ?? body?.measure ?? old?.measure?.id ?? old?.measure;
      if (!mid || id) return;
      const ord = ['', '1st', '2nd', '3rd'][Number(saved?.reading_no ?? body?.reading_no)] || `${body?.reading_no || ''}th`;
      await api.logHistory({
        measure: mid,
        action: `${ord} Reading (${saved?.result ?? body?.result ?? 'recorded'})`,
        remarks: saved?.remarks ?? body?.remarks ?? null,
        user,
      });
    },
    fields: [
      sel('reading_no', 'Reading', R3, { required: true }),
      rel('session', 'Session', 'lt_sessions', 'session_no', { required: true }),
      sel('result', 'Result', ['passed', 'referred', 'deferred', 'amended'], { required: true }),
      { key: 'remarks', label: 'Remarks', full: true },
    ],
  },
  votes: {
    title: 'Votes', collection: 'lt_votes', sort: 'reading_no', roles: staffCrud, beforeSave: bump('reading_no'),
    summary: (rows) => ['yea', 'nay', 'abstain', 'absent'].map((v) => `${v[0].toUpperCase()}${v.slice(1)} ${rows.filter((r) => r.vote === v).length}`).join(' · '),
    fields: [
      rel('session', 'Session', 'lt_sessions', 'session_no', { required: true }),
      sel('reading_no', 'Reading', R3, { required: true }),
      rel('member', 'Member', 'lt_members', 'full_name', { required: true }),
      sel('vote', 'Vote', ['yea', 'nay', 'abstain', 'absent'], { required: true }),
    ],
  },
  relations: {
    title: 'Related Measures', collection: 'lt_measure_relations', roles: staffCrud,
    fields: [rel('related_measure', 'Related measure', 'lt_measures', 'reference_no', { required: true }), sel('relation', 'Relation', ['amends', 'repeals', 'supersedes', 'implements', 'related'], { required: true })],
  },
  comments: {
    title: 'Comments', collection: 'lt_comments', sort: 'date_created', defaults: (u) => ({ author: u.id }),
    scope: (u, r) => (S.includes(r) ? undefined : { visibility: { _in: ['members'] } }),
    roles: { view: INT, create: CM, update: CM, delete: CM },
    rowCan: (a, r, u, role) => S.includes(role) || (r.author?.id ?? r.author) === u.id,
    fields: [
      { key: 'body', label: 'Comment', type: 'textarea', required: true, full: true },
      sel('visibility', 'Visible to', ['internal', 'members', 'secretariat'], { default: 'members' }),
      rel('author', 'Author', 'directus_users', 'first_name', { form: false }),
    ],
  },
  agenda: { ...AGENDA, title: 'Agenda (Order of Business)', path: '/agenda', parts: [] },
  attendance: {
    title: 'Attendance', collection: 'lt_attendance', sortRelation: { key: 'member', sortField: 'sort_order', labelField: 'full_name' }, sort: 'member.sort_order', roles: internalCrud,
    fields: [rel('member', 'Member', 'lt_members', 'full_name', { required: true }), sel('status', 'Status', ['present', 'absent', 'excused', 'late'], { default: 'present' }), { key: 'remarks', label: 'Remarks', full: true }],
  },
  committeeMembers: {
    title: 'Committee Memberships', collection: 'lt_committee_members', roles: staffCrud,
    afterSave: async (saved, { id, body, old }) => {
      const nextMember = saved?.member?.id ?? saved?.member ?? body?.member ?? old?.member?.id ?? old?.member;
      const nextTerm = saved?.term?.id ?? saved?.term ?? body?.term ?? old?.term?.id ?? old?.term;
      if (!nextMember || !nextTerm) return;

      const existing = await api.items('lt_member_terms', {
        filter: {
          member: { _eq: nextMember },
          term: { _eq: nextTerm },
        },
        limit: 1,
      });
      if ((existing.data || []).length) return;

      const member = await api.item('lt_members', nextMember, { fields: 'id,position' });
      if (!member?.data) return;
      await api.create('lt_member_terms', {
        member: nextMember,
        term: nextTerm,
        position: member.data.position || 'member',
      });
    },
    fields: [rel('committee', 'Committee', 'lt_committees', 'name', { required: true }), rel('member', 'Member', 'lt_members', 'full_name', { required: true }), sel('role', 'Role', ['chair', 'vice_chair', 'member'], { default: 'member' }), rel('term', 'Term', 'lt_terms', 'name')],
  },
  memberTerms: {
    title: 'Terms Served & Positions', collection: 'lt_member_terms',
    sortRelation: { key: 'member', sortField: 'sort_order', labelField: 'full_name' },
    roles: internalCrud,
    fields: [rel('member', 'Member', 'lt_members', 'full_name', { required: true }), rel('term', 'Term', 'lt_terms', 'name', { required: true }), sel('position', 'Position in this term', POS, { required: true }), { key: 'remarks', label: 'Remarks', list: false, full: true }],
  },
  authored: {
    title: 'Authored Measures', collection: 'lt_measures', readOnly: true, roles: { view: ALL },
    fields: [{ key: 'reference_no', label: 'Ref #' }, { key: 'title', label: 'Title' }, { key: 'status', label: 'Status' }],
  },
  movements: MOVEMENTS,
};

// Headings for list pages: [breadcrumb group, one-line explanation]
const META = {
  '/members': ['Records', 'Members, their terms served and positions. Link each login here so members can author measures.'],
  '/committees': ['Operations', 'Committee composition, referrals and documents.'],
  '/sessions': ['Operations', 'Plan a session, build its Order of Business, publish it, then run it live.'],
  '/movements': ['Operations', 'Chain-of-custody log for physical and official legislative documents routed across offices.'],
  '/tasks': ['Operations', 'Follow-ups assigned to people or committees.'],
  '/documents/manage': ['Records', 'Every attachment is stored once here and linked to its measure, session or committee.'],
  '/barangays': ['Records', 'Barangays and their Punong Barangays.'],
  '/barangay-review': ['Operations', 'Barangay submissions under review, with their 30-day due dates.'],
  '/ngo': ['Operations', 'NGO accreditation applications and renewals.'],
  '/events': ['Operations', 'Hearings, committee meetings and deadlines. They appear on the calendar.'],
  '/terms': ['Records', 'Legislative terms.'],
  '/backups': ['Administration', 'Database and file backup runs.'],
  '/audit': ['Administration', 'Who changed what, and when.'],
  '/admin/document-types': ['Administration', 'Document categories used across the system.'],
};
RESOURCES.forEach((r) => { const m = META[r.path]; if (m) [r.group, r.desc] = m; });
