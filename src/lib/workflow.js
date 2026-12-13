// Status state machine (client mirror of lt_statuses + the advance Flow for Philippine Municipal Sangguniang Bayan).
export const STATUS = {
  draft: ['Draft', '#64748b'],
  filed: ['Filed', '#0e7c86'],
  under_review: ['Under Review', '#b7791f'],
  calendared: ['Calendared', '#2b6cb0'],
  first_reading: ['First Reading', '#2b6cb0'],
  in_committee: ['In Committee', '#6b46c1'],
  committee_report: ['Committee Report', '#6b46c1'],
  second_reading: ['Second Reading', '#2b6cb0'],
  third_reading: ['Third Reading', '#2b6cb0'],
  approved: ['Approved', '#2f855a'],
  adopted: ['Adopted', '#2f855a'],
  transmitted: ['Transmitted to Mayor', '#0e7c86'],
  signed: ['Signed', '#2f855a'],
  sp_review: ['SP Review', '#5b46c1'],
  published: ['Posted/Published', '#2f855a'],
  effective: ['Effective', '#276749'],
  archived: ['Archived', '#718096'],
  returned: ['Returned to Author', '#c05621'],
  deferred: ['Deferred', '#c05621'],
  withdrawn: ['Withdrawn', '#718096'],
  disapproved: ['Disapproved', '#c53030'],
  vetoed: ['Vetoed', '#c53030'],
};

const ORD = [
  'draft', 'filed', 'under_review', 'calendared', 'first_reading',
  'in_committee', 'committee_report', 'second_reading', 'third_reading',
  'approved', 'transmitted', 'signed', 'sp_review', 'published',
  'effective', 'archived',
];
const RES = ['draft', 'filed', 'under_review', 'calendared', 'adopted', 'transmitted', 'sp_review', 'archived'];
export const PATH = { ordinance: ORD, resolution: RES, proposal: RES };

const EXTRA = {
  under_review: ['returned'],
  third_reading: ['disapproved'],
  adopted: [],
  transmitted: ['vetoed', 'sp_review'],
  sp_review: ['published', 'effective', 'archived', 'returned', 'disapproved'],
  returned: ['filed'],
};

export const PIPELINE_PHASES = [
  { key: 'intake', label: 'Intake & Review', statuses: ['draft', 'filed', 'under_review', 'returned'], color: '#b7791f' },
  { key: 'committee', label: '1st Reading & Committee', statuses: ['calendared', 'first_reading', 'in_committee', 'committee_report'], color: '#6b46c1' },
  { key: 'readings', label: '2nd & 3rd Reading', statuses: ['second_reading', 'third_reading'], color: '#2b6cb0' },
  { key: 'executive', label: 'Mayor & SP Review', statuses: ['approved', 'transmitted', 'signed', 'sp_review'], color: '#0e7c86' },
  { key: 'enacted', label: 'Adopted, Enacted & Archived', statuses: ['adopted', 'published', 'effective', 'archived'], color: '#2f855a' },
];

export const MOVEMENT_UNITS = [
  'Office of the Sangguniang Bayan (Secretariat)',
  'Presiding Officer / Vice-Mayor',
  'SB Committee',
  'Office of the Municipal Mayor',
  'Sangguniang Panlalawigan (SP)',
  'Municipal Treasurer / Budget / MPDC',
  'Public Posting / Bulletin Board',
  'Records & Archives Unit',
];

export const MOVEMENT_TARGET = {
  in_committee: 'SB Committee',
  transmitted: 'Office of the Municipal Mayor',
  sp_review: 'Sangguniang Panlalawigan (SP)',
  published: 'Public Posting / Bulletin Board',
  archived: 'Records & Archives Unit',
};

const FINAL = new Set(['archived', 'withdrawn', 'disapproved', 'vetoed']);
const REMARKS = new Set(['returned', 'deferred', 'withdrawn', 'disapproved', 'vetoed']);
export const needsRemarks = (to) => REMARKS.has(to);
export const isFinal = (s) => FINAL.has(s);
export const isStaff = (role) => role === 'administrator' || role === 'secretariat';

export function nextSteps(m) {
  if (m.status === 'deferred') {
    const restore = m.deferred_from_status;
    return restore && (PATH[m.type] || RES).includes(restore) ? [restore] : ['calendared'];
  }
  if (FINAL.has(m.status)) return [];
  const p = PATH[m.type] || RES;
  const i = p.indexOf(m.status);
  let next = i >= 0 && i < p.length - 1 ? [p[i + 1]] : [];
  if (m.type === 'resolution') {
    if (m.status === 'adopted') {
      next = ['archived', 'transmitted', 'sp_review'];
    } else if (m.status === 'transmitted') {
      next = ['archived', 'sp_review'];
    } else if (m.status === 'sp_review') {
      next = ['archived', 'returned', 'disapproved'];
    } else if (m.status === 'returned') {
      next = ['filed'];
    }
  } else {
    next.push(...(EXTRA[m.status] || []));
  }
  if (m.type !== 'ordinance') {
    if (m.status === 'calendared') next.push('first_reading');
    if (m.status === 'first_reading') next.push('in_committee', 'adopted');
    if (m.status === 'in_committee') next.push('committee_report', 'adopted');
    if (m.status === 'committee_report') next.push('adopted');
  }
  if (!['draft', 'returned'].includes(m.status)) next.push('deferred', 'withdrawn');
  return [...new Set(next)];
}

export function canAdvance(role, userId, m, to, committeeAuthority = false) {
  if (isStaff(role)) return true;
  if ((role === 'committee_chair' || committeeAuthority) && to === 'committee_report') return true;
  if (role === 'presiding_officer' && m.status === 'deferred') return true;
  if (role === 'presiding_officer') return ['approved', 'adopted', 'disapproved', 'signed'].includes(to);
  if (isMember(role) && m.author?.user === userId) {
    return (['draft', 'returned'].includes(m.status) && to === 'filed') ||
      (to === 'withdrawn' && ['filed', 'under_review', 'returned'].includes(m.status));
  }
  return false; // auditor, visitor and everyone else: read-only
}

export function blockers(m, docs, to, c = {}) {
  const out = [];
  if (to === 'in_committee' && !c.referrals?.length) out.push('Create a committee referral first.');
  if (to === 'third_reading' && !c.readings?.length) out.push('Record the second reading first.');
  if (['approved', 'adopted', 'disapproved'].includes(to) && !c.votes?.length) out.push('Record the votes first.');
  if (to === 'calendared' && !docs.length) out.push('Attach the required documents first.');
  const hasCommitteeReport = docs.some((d) => d.doc_type === 'committee_report') || (c.referrals || []).some((r) => !!r.report_document);
  if (to === 'committee_report' && !hasCommitteeReport) out.push('Attach the committee report document.');
  if (to === 'signed') {
    const signedTypes = m?.type === 'resolution'
      ? ['signed_resolution', 'signed_copy']
      : ['signed_ordinance', 'signed_copy'];
    if (!docs.some((d) => signedTypes.includes(d.doc_type))) out.push('Upload the signed copy.');
  }
  return out;
}

export const isMember = (role) => role === 'member' || role === 'committee_chair';
// Role names are matched case-insensitively; these aliases map common custom names onto the app's roles.
const ALIAS = {
  secretariat_staff: 'secretariat',
  sb_member: 'member',
  sb_members: 'member',
  secretariat_member: 'member',
  secretariat_members: 'member',
  viewer: 'visitor',
  guest: 'visitor',
  chair: 'committee_chair',
};
export const normRole = (name = '') => {
  const k = name.toLowerCase().trim().replace(/[\s-]+/g, '_');
  return ALIAS[k] || k;
};

// Plain-language guidance shown on the measure page: what happens next and who does it.
export const HINT = {
  draft: { next: 'The author submits the draft to the Secretariat.', who: 'the author' },
  filed: { next: 'The Secretariat checks that the filing is complete and starts the review.', who: 'the Secretariat' },
  under_review: { next: 'The Secretariat puts it on a session agenda, or returns it to the author with remarks.', who: 'the Secretariat' },
  returned: { next: 'The author revises it and files it again.', who: 'the author' },
  calendared: { next: 'It is taken up on first reading when the session opens.', who: 'the Secretariat, during the session' },
  first_reading: { next: 'Refer it to a committee. Create the referral first.', who: 'the Secretariat' },
  in_committee: { next: 'The committee holds hearings and submits its report.', who: 'the committee chair or Secretariat' },
  committee_report: { next: 'Calendar it for second reading.', who: 'the Secretariat' },
  second_reading: { next: 'Take it on third reading at a following session.', who: 'the Secretariat, during the session' },
  third_reading: { next: 'Members vote. Record the votes, then mark it Approved or Disapproved.', who: 'the Secretariat and Presiding Officer' },
  approved: { next: 'Transmit the approved measure to the Mayor.', who: 'the Secretariat' },
  adopted: { next: 'Archive the adopted resolution if no external transmittal is required. Transmission to the Mayor or Sangguniang Panlalawigan is optional.', who: 'the Secretariat' },
  transmitted: { next: 'Waiting for the Mayor to sign or veto. Upload the signed copy.', who: 'the Mayor, then the Secretariat' },
  signed: { next: 'Forward the signed ordinance to the Sangguniang Panlalawigan (SP) for review within 3 days (RA 7160 Sec. 56).', who: 'the Secretariat' },
  sp_review: { next: 'Under 30-day Sangguniang Panlalawigan review. Record SP validation or proceed to posting/publication.', who: 'the Sangguniang Panlalawigan & Secretariat' },
  published: { next: 'Post and publish it, then record the effectivity date.', who: 'the Secretariat' },
  effective: { next: 'Archive it once everything is complete.', who: 'the Secretariat' },
  deferred: { next: 'Deferred pending reconsideration. Restore the measure to the stage where it was deferred and act on the motion under the Council rules.', who: 'the Presiding Officer and Secretariat' },
};

export function hintForMeasure(m) {
  if (m.type === 'resolution') {
    if (m.status === 'adopted') return { next: 'Keep the resolution in the SB record as adopted and archived, or choose an optional external transmittal to the Mayor or SP.', who: 'the Secretariat' };
    if (m.status === 'transmitted') return { next: 'Optional external transmittal is in progress. Archive it after custody is complete or record optional SP review.', who: 'the Secretariat' };
    if (m.status === 'sp_review') return { next: 'Optional SP review is in progress. Record the SP action, or archive the resolution if no further action is required.', who: 'the Sangguniang Panlalawigan & Secretariat' };
  }
  if (m.status === 'transmitted') return { next: 'Waiting for the Mayor to sign or veto. Upload the signed copy.', who: 'the Mayor, then the Secretariat' };
  return HINT[m.status];
}
