#!/usr/bin/env node
/**
 * Idempotent Directus 11 schema, relation, role, and access policy migration
 * for the SB Legislative Tracking System.
 *
 * Usage:
 *   DIRECTUS_URL=http://localhost:8055 DIRECTUS_TOKEN=... node directus/schema.mjs
 */
import { get, post, patch, slug } from './client.mjs';

const uuidPk = (name) => ({
  field: 'id',
  type: 'uuid',
  meta: { hidden: true, readonly: true, interface: 'input', special: ['uuid'] },
  schema: { is_primary_key: true, has_auto_increment: false, is_nullable: false },
});

const f = (field, type, meta = {}, schema = {}) => ({ field, type, meta, schema });
const str = (field, opts = {}) => f(field, 'string', { interface: opts.interface || 'input', options: opts.options }, { is_nullable: !opts.required, max_length: opts.max || 255, default_value: opts.default });
const txt = (field, opts = {}) => f(field, 'text', { interface: 'input-multiline' }, { is_nullable: !opts.required });
const int = (field, opts = {}) => f(field, 'integer', { interface: 'input' }, { is_nullable: !opts.required, default_value: opts.default });
const dec = (field, opts = {}) => f(field, 'float', { interface: 'input' }, { is_nullable: !opts.required });
const bool = (field, def = false) => f(field, 'boolean', { interface: 'boolean' }, { is_nullable: false, default_value: def });
const dt = (field, type = 'date', required = false) =>
  f(field, type === 'datetime' ? 'dateTime' : type, { interface: 'datetime' }, { is_nullable: !required });
const tsAuto = (field) => f(field, 'timestamp', { interface: 'datetime', special: ['date-created'], readonly: true }, { is_nullable: true });
const m2o = (field, { special, interface: iface = 'select-dropdown-m2o', required = false } = {}) =>
  f(field, 'uuid', { interface: iface, ...(special ? { special } : {}) }, { is_nullable: !required });

const COLLECTIONS = [
  {
    collection: 'lt_settings',
    meta: { singleton: true, icon: 'settings', note: 'Municipality & legislative configuration' },
    schema: {},
    fields: [
      { field: 'id', type: 'integer', meta: { hidden: true }, schema: { is_primary_key: true, has_auto_increment: true } },
      str('lgu_name', { required: true }),
      str('province'),
      str('ref_format', { default: '{ORD. NO.|RES. No.} {YYYY}-{SEQ2}' }),
      int('barangay_review_days', { default: 30 }),
    ],
  },
  {
    collection: 'lt_statuses',
    meta: { icon: 'flag', note: 'Workflow stages lookup' },
    schema: {},
    fields: [
      f('code', 'string', { interface: 'input' }, { is_primary_key: true, is_nullable: false, max_length: 64 }),
      str('label', { required: true }),
      int('sort_order'),
      bool('is_terminal', false),
    ],
    pkField: 'code',
  },
  {
    collection: 'lt_terms',
    meta: { icon: 'account_balance', note: 'Sangguniang Bayan terms' },
    schema: {},
    fields: [uuidPk(), str('name', { required: true }), dt('start_date', 'date', true), dt('end_date', 'date', true), bool('is_current', false)],
  },
  {
    collection: 'lt_numbering',
    meta: { icon: 'tag', note: 'Yearly reference number sequence counters' },
    schema: {},
    fields: [uuidPk(), str('type', { required: true }), int('year', { required: true }), int('last_no', { default: 0 })],
  },
  {
    collection: 'lt_document_types',
    meta: { icon: 'label', note: 'Document categories' },
    schema: {},
    fields: [uuidPk(), str('name', { required: true }), str('code', { required: true }), str('applies_to'), bool('is_active', true)],
  },
  {
    collection: 'lt_members',
    meta: { icon: 'person', note: 'SB Members, Presiding Officer, Ex-Officio & Secretary' },
    schema: {},
    fields: [
      uuidPk(),
      m2o('avatar', { interface: 'file-image' }),
      str('full_name', { required: true }),
      str('position', { required: true }),
      int('sort_order', { default: 999 }),
      str('salutation', { default: 'Sir' }),
      str('email'),
      str('phone'),
      m2o('user'),
      str('status', { default: 'active' }),
    ],
  },
  {
    collection: 'lt_member_terms',
    meta: { icon: 'history_edu' },
    schema: {},
    fields: [uuidPk(), m2o('member', { required: true }), m2o('term', { required: true }), str('position', { required: true }), txt('remarks')],
  },
  {
    collection: 'lt_committees',
    meta: { icon: 'groups' },
    schema: {},
    fields: [uuidPk(), str('name', { required: true }), m2o('chair'), m2o('vice_chair'), txt('description'), str('status', { default: 'active' })],
  },
  {
    collection: 'lt_committee_members',
    meta: { icon: 'group_add' },
    schema: {},
    fields: [uuidPk(), m2o('committee', { required: true }), m2o('member', { required: true }), str('role', { default: 'member' }), m2o('term')],
  },
  {
    collection: 'lt_measures',
    meta: { icon: 'gavel', note: 'Municipal Ordinances and Resolutions' },
    schema: {},
    fields: [
      uuidPk(),
      str('reference_no', { required: true }),
      str('type', { required: true }),
      str('title', { required: true, max: 500 }),
      txt('summary'),
      m2o('author'),
      str('status', { required: true, default: 'draft', max: 64 }),
      str('deferred_from_status', { max: 64 }),
      dt('date_deferred', 'date'),
      str('priority', { default: 'normal' }),
      dt('date_filed', 'date'),
      dt('target_date', 'date'),
      dt('date_approved', 'date'),
      dt('date_transmitted_mayor', 'date'),
      dt('date_signed', 'date'),
      dt('date_sp_transmitted', 'date'),
      dt('sp_review_due', 'date'),
      dt('date_sp_reviewed', 'date'),
      str('sp_resolution_no'),
      txt('sp_action'),
      dt('date_posted', 'date'),
      dt('date_effective', 'date'),
    ],
  },
  {
    collection: 'lt_measure_history',
    meta: { icon: 'timeline', note: 'Append-only workflow history' },
    schema: {},
    fields: [
      uuidPk(),
      m2o('measure', { required: true }),
      str('from_status'),
      str('to_status', { required: true }),
      str('action_label'),
      txt('remarks'),
      m2o('acted_by'),
      dt('acted_at', 'timestamp'),
    ],
  },
  {
    collection: 'lt_sessions',
    meta: { icon: 'event' },
    schema: {},
    fields: [
      uuidPk(),
      str('session_no', { required: true }),
      str('type', { required: true }),
      dt('date', 'date', true),
      f('start_time', 'time', { interface: 'datetime' }, { is_nullable: true }),
      str('venue', { max: 500 }),
      dt('notice_date', 'date'),
      m2o('presiding_officer'),
      str('status', { default: 'scheduled' }),
      m2o('minutes_document'),
      txt('remarks'),
    ],
  },
  {
    collection: 'lt_barangays',
    meta: { icon: 'location_city' },
    schema: {},
    fields: [uuidPk(), str('name', { required: true }), str('punong_barangay'), str('contact')],
  },
  {
    collection: 'lt_barangay_submissions',
    meta: { icon: 'assignment_turned_in' },
    schema: {},
    fields: [
      uuidPk(),
      m2o('barangay', { required: true }),
      str('submission_type'),
      str('reference_no'),
      str('title', { required: true, max: 500 }),
      dt('date_received', 'date', true),
      dt('review_due', 'date'),
      str('status', { default: 'received' }),
      txt('outcome_remarks'),
    ],
  },
  {
    collection: 'lt_ngo_applications',
    meta: { icon: 'handshake' },
    schema: {},
    fields: [
      uuidPk(),
      str('ngo_name', { required: true }),
      str('representative'),
      dt('date_applied', 'date'),
      str('status', { default: 'received' }),
      str('accreditation_no'),
      dt('valid_until', 'date'),
    ],
  },
  {
    collection: 'lt_documents',
    meta: { icon: 'folder', note: 'Single document store with extracted PDF text' },
    schema: {},
    fields: [
      uuidPk(),
      str('title', { required: true, max: 500 }),
      str('doc_type', { required: true }),
      str('confidentiality', { default: 'internal' }),
      str('status', { default: 'draft' }),
      int('version_no', { default: 1 }),
      bool('is_current', true),
      dt('document_date', 'date'),
      str('physical_location', { max: 500 }),
      str('document_author'),
      int('paperless_id'),
      str('paperless_checksum'),
      m2o('file', { interface: 'file' }),
      txt('extracted_text'),
      m2o('measure'),
      m2o('author'),
      m2o('session'),
      m2o('committee'),
      m2o('barangay_submission'),
      m2o('ngo_application'),
      str('tags', { max: 500 }),
    ],
  },
  {
    collection: 'lt_document_versions',
    meta: { icon: 'file_copy' },
    schema: {},
    fields: [uuidPk(), m2o('document', { required: true }), int('version_no', { required: true }), m2o('file', { interface: 'file' }), m2o('uploaded_by'), dt('uploaded_at', 'timestamp')],
  },
  {
    collection: 'lt_document_movements',
    meta: { icon: 'swap_horiz', note: 'Chain-of-custody movement logs' },
    schema: {},
    fields: [
      uuidPk(),
      m2o('measure'),
      m2o('document'),
      str('from_unit', { required: true }),
      str('to_unit', { required: true }),
      dt('date_out', 'date', true),
      dt('date_received', 'date'),
      str('released_by'),
      str('received_by'),
      txt('remarks'),
    ],
  },
  {
    collection: 'lt_agenda_items',
    meta: { icon: 'list_alt' },
    schema: {},
    fields: [
      uuidPk(),
      m2o('session', { required: true }),
      m2o('parent_item'),
      int('order_no', { required: true }),
      str('section', { required: true }),
      str('ref_no'),
      str('source', { max: 500 }),
      txt('title'),
      txt('subitems'),
      str('birthday_video'),
      m2o('measure'),
      str('result', { default: 'pending' }),
      txt('remarks'),
    ],
  },
  {
    collection: 'lt_referrals',
    meta: { icon: 'forward_to_inbox' },
    schema: {},
    fields: [
      uuidPk(),
      m2o('measure', { required: true }),
      m2o('committee', { required: true }),
      dt('date_referred', 'date', true),
      dt('date_due', 'date', true),
      dt('date_hearing', 'date'),
      dt('date_reported', 'date'),
      m2o('report_document'),
      str('recommendation', { default: 'pending' }),
      str('status', { default: 'open' }),
      txt('remarks'),
    ],
  },
  {
    collection: 'lt_measure_readings',
    meta: { icon: 'menu_book' },
    schema: {},
    fields: [uuidPk(), m2o('measure', { required: true }), int('reading_no', { required: true }), m2o('session', { required: true }), str('result', { required: true }), txt('remarks')],
  },
  {
    collection: 'lt_votes',
    meta: { icon: 'how_to_vote' },
    schema: {},
    fields: [uuidPk(), m2o('measure', { required: true }), m2o('session', { required: true }), int('reading_no', { required: true }), m2o('member', { required: true }), str('vote', { required: true })],
  },
  {
    collection: 'lt_attendance',
    meta: { icon: 'fact_check' },
    schema: {},
    fields: [uuidPk(), m2o('session', { required: true }), m2o('member', { required: true }), str('status', { default: 'present' }), txt('remarks')],
  },
  {
    collection: 'lt_measure_relations',
    meta: { icon: 'link' },
    schema: {},
    fields: [uuidPk(), m2o('measure', { required: true }), m2o('related_measure', { required: true }), str('relation', { required: true })],
  },
  {
    collection: 'lt_tasks',
    meta: { icon: 'check_box' },
    schema: {},
    fields: [uuidPk(), str('title', { required: true }), m2o('measure'), m2o('assigned_user'), dt('due_date', 'date'), str('status', { default: 'open' })],
  },
  {
    collection: 'lt_events',
    meta: { icon: 'calendar_today' },
    schema: {},
    fields: [uuidPk(), str('title', { required: true }), str('event_type'), dt('start_at', 'dateTime', true), dt('end_at', 'dateTime'), str('venue'), m2o('committee')],
  },
  {
    collection: 'lt_comments',
    meta: { icon: 'comment' },
    schema: {},
    fields: [uuidPk(), m2o('measure'), m2o('session'), m2o('committee'), m2o('agenda_item'), txt('body', { required: true }), str('visibility', { default: 'members' }), m2o('author'), tsAuto('date_created')],
  },
  {
    collection: 'lt_watchlist',
    meta: { icon: 'star' },
    schema: {},
    fields: [uuidPk(), m2o('measure', { required: true }), m2o('user', { required: true })],
  },
  {
    collection: 'lt_backup_logs',
    meta: { icon: 'backup' },
    schema: {},
    fields: [uuidPk(), dt('run_at', 'dateTime', true), str('type'), str('status'), str('location', { max: 500 }), dec('size_mb'), txt('notes')],
  },
];

// [collection, field, related_collection, on_delete]
const RELATIONS = [
  ['lt_members', 'avatar', 'directus_files', 'SET NULL'],
  ['lt_members', 'user', 'directus_users', 'SET NULL'],
  ['lt_member_terms', 'member', 'lt_members', 'CASCADE'],
  ['lt_member_terms', 'term', 'lt_terms', 'CASCADE'],
  ['lt_committees', 'chair', 'lt_members', 'SET NULL'],
  ['lt_committees', 'vice_chair', 'lt_members', 'SET NULL'],
  ['lt_committee_members', 'committee', 'lt_committees', 'CASCADE'],
  ['lt_committee_members', 'member', 'lt_members', 'CASCADE'],
  ['lt_committee_members', 'term', 'lt_terms', 'SET NULL'],
  ['lt_measures', 'author', 'lt_members', 'SET NULL'],
  ['lt_measure_history', 'measure', 'lt_measures', 'CASCADE'],
  ['lt_measure_history', 'acted_by', 'directus_users', 'SET NULL'],
  ['lt_sessions', 'presiding_officer', 'lt_members', 'SET NULL'],
  ['lt_sessions', 'minutes_document', 'lt_documents', 'SET NULL'],
  ['lt_documents', 'author', 'lt_members', 'SET NULL'],
  ['lt_barangay_submissions', 'barangay', 'lt_barangays', 'CASCADE'],
  ['lt_documents', 'file', 'directus_files', 'SET NULL'],
  ['lt_documents', 'measure', 'lt_measures', 'SET NULL'],
  ['lt_documents', 'session', 'lt_sessions', 'SET NULL'],
  ['lt_documents', 'committee', 'lt_committees', 'SET NULL'],
  ['lt_documents', 'barangay_submission', 'lt_barangay_submissions', 'SET NULL'],
  ['lt_documents', 'ngo_application', 'lt_ngo_applications', 'SET NULL'],
  ['lt_document_versions', 'document', 'lt_documents', 'CASCADE'],
  ['lt_document_versions', 'file', 'directus_files', 'SET NULL'],
  ['lt_document_versions', 'uploaded_by', 'directus_users', 'SET NULL'],
  ['lt_document_movements', 'measure', 'lt_measures', 'CASCADE'],
  ['lt_document_movements', 'document', 'lt_documents', 'SET NULL'],
  ['lt_agenda_items', 'session', 'lt_sessions', 'CASCADE'],
  ['lt_agenda_items', 'parent_item', 'lt_agenda_items', 'SET NULL'],
  ['lt_agenda_items', 'measure', 'lt_measures', 'SET NULL'],
  ['lt_referrals', 'measure', 'lt_measures', 'CASCADE'],
  ['lt_referrals', 'committee', 'lt_committees', 'CASCADE'],
  ['lt_referrals', 'report_document', 'lt_documents', 'SET NULL'],
  ['lt_measure_readings', 'measure', 'lt_measures', 'CASCADE'],
  ['lt_measure_readings', 'session', 'lt_sessions', 'CASCADE'],
  ['lt_votes', 'measure', 'lt_measures', 'CASCADE'],
  ['lt_votes', 'session', 'lt_sessions', 'CASCADE'],
  ['lt_votes', 'member', 'lt_members', 'CASCADE'],
  ['lt_attendance', 'session', 'lt_sessions', 'CASCADE'],
  ['lt_attendance', 'member', 'lt_members', 'CASCADE'],
  ['lt_measure_relations', 'measure', 'lt_measures', 'CASCADE'],
  ['lt_measure_relations', 'related_measure', 'lt_measures', 'CASCADE'],
  ['lt_tasks', 'measure', 'lt_measures', 'SET NULL'],
  ['lt_tasks', 'assigned_user', 'directus_users', 'SET NULL'],
  ['lt_events', 'committee', 'lt_committees', 'SET NULL'],
  ['lt_comments', 'measure', 'lt_measures', 'CASCADE'],
  ['lt_comments', 'session', 'lt_sessions', 'CASCADE'],
  ['lt_comments', 'committee', 'lt_committees', 'CASCADE'],
  ['lt_comments', 'agenda_item', 'lt_agenda_items', 'CASCADE'],
  ['lt_comments', 'author', 'directus_users', 'SET NULL'],
  ['lt_watchlist', 'measure', 'lt_measures', 'CASCADE'],
  ['lt_watchlist', 'user', 'directus_users', 'CASCADE'],
];

const ROLES_TO_ENSURE = [
  { name: 'Secretariat', icon: 'edit_document', description: 'Sangguniang Bayan Secretariat full legislative operations' },
  { name: 'Presiding Officer', icon: 'gavel', description: 'Vice Mayor / Presiding Officer' },
  { name: 'Member', icon: 'person', description: 'Sangguniang Bayan Member' },
  { name: 'Committee Chair', icon: 'groups', description: 'Committee Chairperson' },
  { name: 'Auditor', icon: 'visibility', description: 'Read-only oversight including audit trail' },
  { name: 'Visitor', icon: 'public', description: 'Public read-only access to non-draft measures, public documents, and calendar' },
];

const INT_VIEW_COLLECTIONS = [
  'lt_measures', 'lt_measure_history', 'lt_documents', 'lt_document_versions', 'lt_document_movements',
  'lt_sessions', 'lt_agenda_items', 'lt_committees', 'lt_committee_members', 'lt_members', 'lt_member_terms',
  'lt_terms', 'lt_referrals', 'lt_measure_readings', 'lt_votes', 'lt_attendance', 'lt_measure_relations',
  'lt_events', 'lt_barangays', 'lt_barangay_submissions', 'lt_ngo_applications', 'lt_settings',
  'lt_statuses', 'lt_document_types',
];

async function ensureCollections() {
  const existing = await get('/collections');
  const colNames = new Set(existing.map((c) => c.collection));

  for (const def of COLLECTIONS) {
    if (!colNames.has(def.collection)) {
      console.log(`Creating collection ${def.collection}...`);
      const pk = def.pkField || 'id';
      const pkDef = def.fields.find((x) => x.field === pk);
      await post('/collections', {
        collection: def.collection,
        meta: def.meta,
        schema: def.schema,
        fields: [pkDef],
      });
    }
    const curFields = new Set((await get(`/fields/${def.collection}`)).map((x) => x.field));
    for (const fld of def.fields) {
      if (!curFields.has(fld.field)) {
        console.log(`  + field ${def.collection}.${fld.field}`);
        await post(`/fields/${def.collection}`, fld);
      }
    }
  }
}

async function ensureRelations() {
  const existing = await get('/relations');
  const key = (r) => `${r.collection}.${r.field}`;
  const seen = new Set(existing.map(key));

  for (const [collection, field, related_collection, on_delete] of RELATIONS) {
    if (seen.has(`${collection}.${field}`)) continue;
    console.log(`Creating relation ${collection}.${field} -> ${related_collection}`);
    await post('/relations', {
      collection,
      field,
      related_collection,
      meta: { one_deselect_action: 'nullify' },
      schema: { on_delete },
    });
  }
}

async function ensureRolesAndPolicies() {
  const roles = await get('/roles');
  const byName = new Map(roles.map((r) => [slug(r.name), r]));

  for (const r of ROLES_TO_ENSURE) {
    if (!byName.has(slug(r.name))) {
      console.log(`Creating role ${r.name}...`);
      const created = await post('/roles', r);
      byName.set(slug(r.name), created);
    }
  }

  const policies = await get('/policies');
  const polByName = new Map(policies.map((p) => [slug(p.name), p]));

  async function upsertPolicy(name, rules) {
    let pol = polByName.get(slug(name));
    if (!pol) {
      console.log(`Creating policy "${name}"...`);
      pol = await post('/policies', { name, app_access: true, admin_access: false });
      polByName.set(slug(name), pol);
    }
    const existingPerms = await get(`/permissions?filter[policy][_eq]=${pol.id}&limit=-1`);
    const permMap = new Map(existingPerms.map((p) => [`${p.collection}:${p.action}`, p]));
    for (const rule of rules) {
      const k = `${rule.collection}:${rule.action}`;
      const payload = { policy: pol.id, permissions: null, validation: null, presets: null, fields: ['*'], ...rule };
      if (!permMap.has(k)) {
        await post('/permissions', payload);
      } else {
        await patch(`/permissions/${permMap.get(k).id}`, payload);
      }
    }
    return pol;
  }

  const staffCrud = [
    ...INT_VIEW_COLLECTIONS.filter((c) => !['lt_measure_history', 'lt_settings'].includes(c))
      .flatMap((c) => ['read', 'create', 'update', 'delete'].map((action) => ({ collection: c, action }))),
    { collection: 'lt_measure_history', action: 'read' },
    { collection: 'lt_measure_history', action: 'create' },
    { collection: 'lt_referrals', action: 'update' },
    { collection: 'lt_documents', action: 'update' },
    { collection: 'lt_settings', action: 'read' },
    { collection: 'lt_numbering', action: 'read' },
    { collection: 'lt_numbering', action: 'create' },
    { collection: 'lt_numbering', action: 'update' },
    { collection: 'lt_tasks', action: 'read' },
    { collection: 'lt_tasks', action: 'create' },
    { collection: 'lt_tasks', action: 'update' },
    { collection: 'lt_tasks', action: 'delete' },
    { collection: 'lt_comments', action: 'read' },
    { collection: 'lt_comments', action: 'create' },
    { collection: 'lt_comments', action: 'update' },
    { collection: 'lt_comments', action: 'delete' },
    { collection: 'lt_watchlist', action: 'read' },
    { collection: 'lt_watchlist', action: 'create' },
    { collection: 'lt_watchlist', action: 'delete' },
    { collection: 'directus_files', action: 'read' },
    { collection: 'directus_files', action: 'create' },
    { collection: 'directus_users', action: 'read' },
    { collection: 'directus_notifications', action: 'read', permissions: { recipient: { _eq: '$CURRENT_USER' } } },
    { collection: 'directus_notifications', action: 'create' },
    { collection: 'directus_notifications', action: 'update', permissions: { recipient: { _eq: '$CURRENT_USER' } } },
    { collection: 'directus_activity', action: 'read' },
  ];

  const memberRules = [
    ...INT_VIEW_COLLECTIONS.filter((c) => !['lt_documents', 'lt_measures'].includes(c)).map((c) => ({ collection: c, action: 'read' })),
    { collection: 'lt_documents', action: 'read', permissions: { confidentiality: { _neq: 'restricted' } } },
    { collection: 'lt_documents', action: 'create' },
    { collection: 'lt_documents', action: 'update' },
    { collection: 'lt_referrals', action: 'update' },
    {
      collection: 'lt_measures',
      action: 'update',
      permissions: {
        _or: [
          { status: { _eq: 'in_committee' } },
          { status: { _eq: 'committee_report' } },
          { author: { user: { _eq: '$CURRENT_USER' } }, status: { _in: ['draft', 'returned'] } },
        ],
      },
    },
    { collection: 'lt_measures', action: 'read', permissions: { _or: [{ status: { _neq: 'draft' } }, { author: { user: { _eq: '$CURRENT_USER' } } }] } },
    { collection: 'lt_measures', action: 'create' },
    { collection: 'lt_measure_history', action: 'create' },
    { collection: 'lt_numbering', action: 'read' },
    { collection: 'lt_numbering', action: 'create' },
    { collection: 'lt_numbering', action: 'update' },
    { collection: 'lt_tasks', action: 'read', permissions: { assigned_user: { _eq: '$CURRENT_USER' } } },
    { collection: 'lt_tasks', action: 'create' },
    { collection: 'lt_tasks', action: 'update', permissions: { assigned_user: { _eq: '$CURRENT_USER' } } },
    { collection: 'lt_comments', action: 'read', permissions: { visibility: { _in: ['members'] } } },
    { collection: 'lt_comments', action: 'create' },
    { collection: 'lt_comments', action: 'update', permissions: { author: { _eq: '$CURRENT_USER' } } },
    { collection: 'lt_comments', action: 'delete', permissions: { author: { _eq: '$CURRENT_USER' } } },
    { collection: 'lt_watchlist', action: 'read', permissions: { user: { _eq: '$CURRENT_USER' } } },
    { collection: 'lt_watchlist', action: 'create' },
    { collection: 'lt_watchlist', action: 'delete', permissions: { user: { _eq: '$CURRENT_USER' } } },
    { collection: 'directus_files', action: 'read' },
    { collection: 'directus_files', action: 'create' },
    { collection: 'directus_users', action: 'read' },
    { collection: 'directus_notifications', action: 'read', permissions: { recipient: { _eq: '$CURRENT_USER' } } },
    { collection: 'directus_notifications', action: 'create' },
    { collection: 'directus_notifications', action: 'update', permissions: { recipient: { _eq: '$CURRENT_USER' } } },
  ];

  const chairRules = [
    ...memberRules,
    { collection: 'lt_referrals', action: 'update' },
    { collection: 'lt_documents', action: 'update' },
    {
      collection: 'lt_measures',
      action: 'update',
      permissions: {
        _or: [
          { status: { _eq: 'in_committee' } },
          { author: { user: { _eq: '$CURRENT_USER' } }, status: { _in: ['draft', 'returned'] } },
        ],
      },
    },
  ];

  const poRules = [
    ...INT_VIEW_COLLECTIONS.filter((c) => c !== 'lt_documents').map((c) => ({ collection: c, action: 'read' })),
    { collection: 'lt_measures', action: 'update' },
    { collection: 'lt_measure_history', action: 'create' },
    { collection: 'lt_documents', action: 'read', permissions: { confidentiality: { _neq: 'restricted' } } },
    { collection: 'lt_comments', action: 'read', permissions: { visibility: { _in: ['members'] } } },
    { collection: 'lt_comments', action: 'create' },
    { collection: 'lt_watchlist', action: 'read', permissions: { user: { _eq: '$CURRENT_USER' } } },
    { collection: 'lt_watchlist', action: 'create' },
    { collection: 'lt_watchlist', action: 'delete', permissions: { user: { _eq: '$CURRENT_USER' } } },
    { collection: 'directus_files', action: 'read' },
    { collection: 'directus_users', action: 'read' },
    { collection: 'directus_activity', action: 'read' },
    { collection: 'directus_notifications', action: 'read', permissions: { recipient: { _eq: '$CURRENT_USER' } } },
    { collection: 'directus_notifications', action: 'update', permissions: { recipient: { _eq: '$CURRENT_USER' } } },
  ];

  const auditorRules = [
    ...INT_VIEW_COLLECTIONS.filter((c) => c !== 'lt_documents').map((c) => ({ collection: c, action: 'read' })),
    { collection: 'lt_documents', action: 'read', permissions: { confidentiality: { _neq: 'restricted' } } },
    { collection: 'lt_backup_logs', action: 'read' },
    { collection: 'directus_files', action: 'read' },
    { collection: 'directus_activity', action: 'read' },
    { collection: 'directus_notifications', action: 'read', permissions: { recipient: { _eq: '$CURRENT_USER' } } },
  ];

  const visitorRules = [
    { collection: 'lt_measures', action: 'read', permissions: { status: { _neq: 'draft' } } },
    { collection: 'lt_measure_history', action: 'read' },
    { collection: 'lt_documents', action: 'read', permissions: { confidentiality: { _eq: 'public' } } },
    { collection: 'lt_document_versions', action: 'read' },
    { collection: 'lt_sessions', action: 'read' },
    { collection: 'lt_agenda_items', action: 'read' },
    { collection: 'lt_committees', action: 'read' },
    { collection: 'lt_events', action: 'read' },
    { collection: 'lt_settings', action: 'read' },
    { collection: 'directus_files', action: 'read' },
  ];

  const polSecretariat = await upsertPolicy('SB Secretariat Policy', staffCrud);
  const polMember = await upsertPolicy('SB Member Policy', memberRules);
  const polChair = await upsertPolicy('SB Committee Chair Policy', chairRules);
  const polPO = await upsertPolicy('SB Presiding Officer Policy', poRules);
  const polAuditor = await upsertPolicy('SB Auditor Policy', auditorRules);
  const polVisitor = await upsertPolicy('SB Visitor Policy', visitorRules);

  const accessList = await get('/access?limit=-1');
  const linked = new Set(accessList.map((a) => `${a.role}:${a.policy}`));

  const links = [
    [byName.get('secretariat')?.id, polSecretariat.id],
    [byName.get('member')?.id, polMember.id],
    // Committee chairs remain SB members: grant the member policy as well as chair policy.
    [byName.get('committee chair')?.id, polMember.id],
    [byName.get('committee chair')?.id, polChair.id],
    [byName.get('presiding officer')?.id, polPO.id],
    [byName.get('auditor')?.id, polAuditor.id],
    [byName.get('visitor')?.id, polVisitor.id],
  ];

  for (const [roleId, policyId] of links) {
    if (roleId && policyId && !linked.has(`${roleId}:${policyId}`)) {
      await post('/access', { role: roleId, policy: policyId });
    }
  }
}

async function syncMemberTermsFromCommitteeMembers() {
  const memberships = await get('/items/lt_committee_members?fields=member.id,member.position,term.id&limit=-1');
  const memberTerms = await get('/items/lt_member_terms?fields=member.id,term.id&limit=-1');
  const existing = new Set(memberTerms
    .filter((row) => row.member && row.term)
    .map((row) => `${row.member.id || row.member}:${row.term.id || row.term}`));

  let created = 0;
  for (const membership of memberships) {
    const memberId = membership.member?.id || membership.member;
    const termId = membership.term?.id || membership.term;
    if (!memberId || !termId) continue;

    const key = `${memberId}:${termId}`;
    if (existing.has(key)) continue;

    await post('/items/lt_member_terms', {
      member: memberId,
      term: termId,
      position: membership.member?.position || 'member',
    });
    existing.add(key);
    created += 1;
  }

  if (created) {
    console.log(`Synced ${created} committee member${created === 1 ? '' : 's'} into member terms.`);
  }
}

async function main() {
  console.log('Migrating Directus 11 schema & policies...');
  await ensureCollections();
  await ensureRelations();
  await ensureRolesAndPolicies();
  await syncMemberTermsFromCommitteeMembers();
  console.log('Directus 11 schema, relations, roles, and policies are ready.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
