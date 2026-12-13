#!/usr/bin/env node
/**
 * Development Sample Data Seed for Directus 11
 *
 * Runs clean production baseline, then seeds sample @stacruz-sis.site users,
 * SB members, committees, sessions, agenda items, measures (including sp_review),
 * referrals, document movements, barangays, and events.
 *
 * NEVER run this script against a production database.
 *
 * Usage:
 *   DIRECTUS_URL=http://localhost:8055 DIRECTUS_TOKEN=... DEV_USER_PASSWORD=... \
 *   node directus/seed-dev.mjs
 */
import { get, patch, post, slug } from './client.mjs';
import { runProductionSeed } from './seed-production.mjs';

const DEV_PASSWORD = process.env.DEV_USER_PASSWORD || 'demo123456';
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const ts = (n) => new Date(Date.now() + n * 864e5).toISOString();

async function ensureUser(email, first_name, last_name, roleId) {
  const existing = await get(`/users?filter[email][_eq]=${encodeURIComponent(email)}&limit=1`);
  if (existing.length) return existing[0];
  return post('/users', { email, first_name, last_name, password: DEV_PASSWORD, role: roleId, status: 'active' });
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run dev sample seed when NODE_ENV=production.');
  }
  await runProductionSeed();

  const roles = await get('/roles');
  const roleId = (name) => roles.find((r) => slug(r.name) === slug(name))?.id;

  console.log('6. Seeding sample development users (@stacruz-sis.site)...');
  const uSec = await ensureUser('secretariat@stacruz-sis.site', 'Michael Ryan', 'Bajo', roleId('Secretariat'));
  const uVice = await ensureUser('vice@stacruz-sis.site', 'Charlotte', 'Gallego', roleId('Presiding Officer'));
  const uMem = await ensureUser('member@stacruz-sis.site', 'Maria', 'Santos', roleId('Member'));
  // Committee chair is an assignment, not a replacement for the Member login role.
  const uChair = await ensureUser('chair@stacruz-sis.site', 'Jose', 'Reyes', roleId('Member'));
  await ensureUser('auditor@stacruz-sis.site', 'Ana', 'Auditor', roleId('Auditor'));
  await ensureUser('visitor@stacruz-sis.site', 'Vera', 'Visitor', roleId('Visitor'));

  const existingMembers = await get('/items/lt_members?limit=-1');
  if (existingMembers.length > 0) {
    console.log('Sample data already present (lt_members non-empty). Skipping duplicate dev entities.');
    return;
  }

  console.log('7. Seeding SB members & committees...');
  const membersInput = [
    { sort_order: 0, full_name: 'Hon. Charlotte Fernandez Gallego', position: 'vice_mayor', salutation: "Ma'am", email: 'vice@stacruz-sis.site', user: uVice.id },
    { sort_order: 1, full_name: 'Hon. Maria Santos', position: 'member', salutation: "Ma'am", email: 'member@stacruz-sis.site', user: uMem.id },
    { sort_order: 2, full_name: 'Hon. Jose Reyes', position: 'member', salutation: 'Sir', email: 'chair@stacruz-sis.site', user: uChair.id },
    { sort_order: 3, full_name: 'Hon. Liza Cruz', position: 'member', salutation: "Ma'am" },
    { sort_order: 4, full_name: 'Hon. Ramon Dela Peña', position: 'member', salutation: 'Sir' },
    { sort_order: 5, full_name: 'Hon. Teresa Bautista', position: 'member', salutation: "Ma'am" },
    { sort_order: 6, full_name: 'Hon. Carlo Mendoza', position: 'member', salutation: 'Sir' },
    { sort_order: 7, full_name: 'Hon. Elena Ramos', position: 'member', salutation: "Ma'am" },
    { sort_order: 8, full_name: 'Hon. Paolo Garcia', position: 'member', salutation: 'Sir' },
    { sort_order: 9, full_name: 'Hon. Rina Lopez', position: 'ex_officio_lnb', salutation: "Ma'am" },
    { sort_order: 10, full_name: 'Hon. Marco Villanueva', position: 'ex_officio_sk', salutation: 'Sir' },
    { sort_order: 999, full_name: 'Michael Ryan D. Bajo', position: 'secretary', salutation: 'Sir', email: 'secretariat@stacruz-sis.site', user: uSec.id },
  ];

  const mByName = {};
  for (const m of membersInput) {
    const created = await post('/items/lt_members', { status: 'active', ...m });
    mByName[m.full_name] = created;
  }

  const terms = await get('/items/lt_terms?filter[is_current][_eq]=true&limit=1');
  const curTerm = terms[0];
  if (curTerm) {
    for (const m of Object.values(mByName)) {
      await post('/items/lt_member_terms', { member: m.id, term: curTerm.id, position: m.position });
    }
  }

  const cRules = await post('/items/lt_committees', { name: 'Committee on Rules, Laws, Ordinances and Legal Matters', chair: mByName['Hon. Maria Santos'].id, status: 'active' });
  const cEnv = await post('/items/lt_committees', { name: 'Committee on Environment', chair: mByName['Hon. Paolo Garcia'].id, status: 'active' });
  await post('/items/lt_committees', { name: 'Committee on Finance', chair: mByName['Hon. Jose Reyes'].id, status: 'active' });

  console.log('8. Seeding sample measures, history & movements...');
  const ms1 = await post('/items/lt_measures', {
    reference_no: 'ORD-2026-0012', type: 'ordinance', title: 'Single-Use Plastic Regulation Ordinance',
    summary: 'Regulates single-use plastics in public markets.', author: mByName['Hon. Maria Santos'].id,
    status: 'second_reading', priority: 'high', date_filed: day(-60), target_date: day(20),
  });
  const ms2 = await post('/items/lt_measures', {
    reference_no: 'ORD-2026-0013', type: 'ordinance', title: 'Tourism Development Fee Ordinance',
    summary: 'Environmental fee for tourism sites.', author: mByName['Hon. Jose Reyes'].id,
    status: 'in_committee', priority: 'normal', date_filed: day(-45), target_date: day(-3),
  });
  const ms4 = await post('/items/lt_measures', {
    reference_no: 'ORD-2026-0014', type: 'ordinance', title: 'Local Traffic Code Amendment',
    summary: 'Amends traffic penalties and designated parking zones.', author: mByName['Hon. Liza Cruz'].id,
    status: 'sp_review', priority: 'urgent', date_filed: day(-90), date_approved: day(-14),
    date_transmitted_mayor: day(-12), date_signed: day(-9), date_sp_transmitted: day(-7), sp_review_due: day(23),
  });

  const year = new Date().getFullYear();
  const nums = await get(`/items/lt_numbering?filter[year][_eq]=${year}&filter[type][_eq]=ordinance&limit=1`);
  if (nums[0]) await patch(`/items/lt_numbering/${nums[0].id}`, { last_no: 14 });

  await post('/items/lt_measure_history', { measure: ms1.id, from_status: 'first_reading', to_status: 'in_committee', acted_by: uSec.id, acted_at: ts(-30), remarks: 'Referred to Committee on Environment' });
  await post('/items/lt_measure_history', { measure: ms4.id, from_status: 'signed', to_status: 'sp_review', acted_by: uSec.id, acted_at: ts(-7), remarks: 'Forwarded to SP for 30-day review under RA 7160 Sec. 56' });

  await post('/items/lt_referrals', { measure: ms2.id, committee: cEnv.id, date_referred: day(-40), date_due: day(-3), recommendation: 'pending', status: 'overdue' });
  await post('/items/lt_document_movements', {
    measure: ms4.id, from_unit: 'Office of the Sangguniang Bayan (Secretariat)', to_unit: 'Sangguniang Panlalawigan (SP)',
    date_out: day(-7), released_by: 'Michael Ryan D. Bajo', remarks: 'Transmitted for mandatory 30-day SP Review',
  });

  console.log('9. Seeding sample sessions, agenda items & barangays...');
  const s1 = await post('/items/lt_sessions', {
    session_no: '68', type: 'regular', date: day(1), start_time: '13:00:00',
    venue: 'Session Hall, Sangguniang Bayan', presiding_officer: mByName['Hon. Charlotte Fernandez Gallego'].id, status: 'agenda_published', notice_date: day(-1),
  });
  await post('/items/lt_agenda_items', { session: s1.id, order_no: 1, section: 'call_to_order', result: 'pending' });
  await post('/items/lt_agenda_items', { session: s1.id, order_no: 2, section: 'roll_call', result: 'pending' });
  await post('/items/lt_agenda_items', { session: s1.id, order_no: 3, section: 'second_reading', measure: ms1.id, title: ms1.title, result: 'pending' });

  const b1 = await post('/items/lt_barangays', { name: 'Poblacion', punong_barangay: 'Pedro Dela Cruz' });
  const b2 = await post('/items/lt_barangays', { name: 'Bato', punong_barangay: 'Joseph P. Rebuyon' });
  await post('/items/lt_barangay_submissions', {
    barangay: b2.id, submission_type: 'ordinance', reference_no: 'BRG-2026-02',
    title: 'Barangay Ordinance No. 02, s. 2026 ("Basura Ko, Sagot Ko")', date_received: day(-20), review_due: day(10), status: 'under_review',
  });
  await post('/items/lt_events', { title: 'Public hearing: Tourism Fee Ordinance', event_type: 'hearing', start_at: `${day(5)}T09:30`, end_at: `${day(5)}T11:30`, venue: 'Session Hall', committee: cRules.id });

  console.log('Development sample seed complete.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
