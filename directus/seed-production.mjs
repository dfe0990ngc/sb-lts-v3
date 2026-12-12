#!/usr/bin/env node
/**
 * Clean Production Seed for Directus 11
 *
 * Seeds ONLY essential configuration, workflow statuses, document types,
 * active legislative term, and yearly numbering counters (no demo users or fake measures).
 *
 * Usage:
 *   DIRECTUS_URL=http://localhost:8055 DIRECTUS_TOKEN=... \
 *   LGU_NAME="Municipality of Sta. Cruz" PROVINCE="Davao del Sur" \
 *   node directus/seed-production.mjs
 */
import { get, patch, post } from './client.mjs';

const LGU_NAME = process.env.LGU_NAME || 'Municipality of Sta. Cruz';
const PROVINCE = process.env.PROVINCE || 'Davao del Sur';
const YEAR = Number(process.env.SEED_YEAR || new Date().getFullYear());
const TERM_NAME = process.env.TERM_NAME || '2025–2028';
const TERM_START = process.env.TERM_START || '2025-06-30';
const TERM_END = process.env.TERM_END || '2028-06-30';

const STATUSES = [
  ['draft', 'Draft', 1, false],
  ['filed', 'Submitted / Filed', 2, false],
  ['under_review', 'Secretariat Review', 3, false],
  ['returned', 'Returned for Revision', 4, false],
  ['calendared', 'Calendared for Session', 5, false],
  ['first_reading', 'First Reading', 6, false],
  ['in_committee', 'In Committee', 7, false],
  ['committee_report', 'Committee Report', 8, false],
  ['second_reading', 'Second Reading', 9, false],
  ['third_reading', 'Third & Final Reading', 10, false],
  ['approved', 'Approved by SB', 11, false],
  ['adopted', 'Adopted', 12, true],
  ['transmitted', 'Transmitted to Mayor', 13, false],
  ['signed', 'Signed by Mayor', 14, false],
  ['vetoed', 'Vetoed', 15, true],
  ['sp_review', 'SP Review (30 Days)', 16, false],
  ['published', 'Posted / Published', 17, false],
  ['effective', 'Effective', 18, true],
  ['disapproved', 'Disapproved', 19, true],
  ['withdrawn', 'Withdrawn / Archived', 20, true],
];

const DOC_TYPES = [
  ['Draft Measure', 'draft', 'general'],
  ['Committee Report', 'committee_report', 'ordinance'],
  ['Signed Ordinance', 'signed_ordinance', 'ordinance'],
  ['Signed Resolution', 'signed_resolution', 'resolution'],
  ['Signed Ordinance (Legacy)', 'signed_copy', 'ordinance'],
  ['SP Review Resolution', 'sp_review_action', 'ordinance'],
  ['Session Minutes', 'minutes', 'session'],
  ['Order of Business / Agenda', 'agenda', 'session'],
  ['Other Official Record', 'other', 'general'],
];

export async function runProductionSeed() {
  console.log('1. Checking singleton lt_settings...');
  const curSettings = await get('/items/lt_settings').catch(() => null);
  if (!curSettings?.lgu_name) {
    console.log('   Seeding initial lt_settings...');
    await patch('/items/lt_settings', {
      lgu_name: LGU_NAME,
      province: PROVINCE,
      ref_format: '{ORD. NO.|RES. No.} {YYYY}-{SEQ2}',
      barangay_review_days: 30,
    });
  } else {
    console.log(`   Preserving existing settings (${curSettings.lgu_name}).`);
  }

  console.log('2. Seeding lt_statuses...');
  const existingStatuses = new Set((await get('/items/lt_statuses?limit=-1')).map((s) => s.code));
  for (const [code, label, sort_order, is_terminal] of STATUSES) {
    if (!existingStatuses.has(code)) {
      await post('/items/lt_statuses', { code, label, sort_order, is_terminal });
    }
  }

  console.log('3. Seeding lt_document_types...');
  const existingTypeRows = await get('/items/lt_document_types?limit=-1');
  const existingTypes = new Set(existingTypeRows.map((t) => t.code));
  for (const [name, code, applies_to] of DOC_TYPES) {
    if (!existingTypes.has(code)) {
      await post('/items/lt_document_types', { name, code, applies_to, is_active: true });
      continue;
    }
    const existing = existingTypeRows.find((t) => t.code === code);
    if (existing && (existing.name !== name || existing.applies_to !== applies_to)) {
      await patch(`/items/lt_document_types/${existing.id}`, { name, applies_to, is_active: true });
    }
  }

  console.log('4. Seeding active legislative term...');
  const terms = await get('/items/lt_terms?limit=-1');
  if (!terms.some((t) => t.name === TERM_NAME)) {
    await post('/items/lt_terms', {
      name: TERM_NAME,
      start_date: TERM_START,
      end_date: TERM_END,
      is_current: terms.length === 0,
    });
  }

  console.log(`5. Initializing numbering counters for ${YEAR}...`);
  const nums = await get(`/items/lt_numbering?filter[year][_eq]=${YEAR}&limit=-1`);
  const seenTypes = new Set(nums.map((n) => n.type));
  for (const type of ['ordinance', 'resolution', 'proposal']) {
    if (!seenTypes.has(type)) {
      await post('/items/lt_numbering', { type, year: YEAR, last_no: 0 });
    }
  }

  console.log('Clean production seed complete. Next: create real user accounts and SB member profiles inside Directus/Admin Users.');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runProductionSeed().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
