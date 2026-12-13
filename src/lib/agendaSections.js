// Order of Business of the Sangguniang Bayan Notice of Session (items a–p). Sub-sections of "Calendar of Business" carry a group and number.
export const SECTIONS = [
  ['call_to_order', 'Call to Order', 'ceremony'], ['prayer', 'Prayer', 'ceremony'], ['national_anthem', 'National Anthem', 'ceremony'], ['provincial_hymn', 'Provincial Hymn', 'ceremony'],
  ['municipal_hymn', 'Municipal Hymn', 'ceremony'], ['councilors_creed', "Councilor's Creed", 'ceremony'], ['roll_call', 'Roll Call', 'rollcall'],
  ['approval_of_agenda', "Approval of the agenda of the day's session", 'approval'], ['approval_of_minutes', 'Approval of the journal of proceedings and minutes of the previous session', 'approval'],
  ['privilege_hour', 'Privilege Hour', 'ceremony'], ['question_hour', 'Question Hour', 'ceremony'],
  ['first_reading', 'First Reading and Referral', 'first', true], ['committee_reports', 'Committee Reports', 'report', true],
  ['unfinished_business', 'Unfinished Business', 'business', true, 'Calendar of Business', '1.'], ['second_reading', 'Second Reading', 'business', true, 'Calendar of Business', '2.1'],
  ['third_reading', 'Third and Final Reading', 'business', true, 'Calendar of Business', '2.2'], ['unassigned_business', 'Unassigned Business', 'business', true, 'Calendar of Business', '3.'],
  ['urgent_matter', 'Urgent Matter', 'business', true, 'Calendar of Business', '4.'], ['announcement', 'Announcement', 'ceremony'], ['adjournment', 'Adjournment', 'ceremony'],
].map(([key, label, kind, multi, group, num]) => ({ key, label, kind, multi: !!multi, group, num }));

export const CREED = [
  'I am a Philippine Councilor mandated by law to enact measures and ordinances that redound to the general welfare of my constituents in the pursuit for happiness, peace and prosperity.',
  'I believe in public service above self as the guiding principle of my official acts.',
  'And, as I tread the pathways of local legislation, may the Almighty guide my mind and heart that I shall be true to my constituents and the Filipino people.',
];

export const POSITION_LABEL = {
  vice_mayor: 'Municipal Vice-Mayor',
  member: 'Sangguniang Bayan Member',
  ex_officio_lnb: 'Ex-Officio Member (LNB President)',
  ex_officio_ipmr: 'Ex-Officio Member (IPMR)',
  ex_officio_sk: 'Ex-Officio Member (SK Federation President)',
  secretary: 'Secretary to the Sanggunian',
};

const TOP = SECTIONS.reduce((a, s) => { const k = s.group || s.key; if (!a.includes(k)) a.push(k); return a; }, []);
export const secOf = (key) => SECTIONS.find((s) => s.key === key) || { key, label: String(key).replace(/_/g, ' '), kind: 'business', multi: true };
export const order = (key) => { const i = SECTIONS.findIndex((s) => s.key === key); return i < 0 ? 999 : i; };
export const letterOf = (s) => `${String.fromCharCode(97 + TOP.indexOf(s.group || s.key))})`;
export const tag = (s) => (s.group ? s.num : letterOf(s)); // "a)" … or "2.1" inside the Calendar of Business
export const sortItems = (l) => [...l].sort((a, b) => order(a.section) - order(b.section) || a.order_no - b.order_no);
export const rid = (x) => x?.id ?? x;
export const itemText = (i, m) => (m ? `${m.reference_no} — ${m.title}` : [i.ref_no, i.source, i.title].filter(Boolean).join(' ') || secOf(i.section).label);

export const ACTIONS = {
  ceremony: [['noted', 'Done']],
  rollcall: [['noted', 'Confirm Roll Call']],
  approval: [['approved', 'Approved'], ['deferred', 'Deferred']],
  first: [['referred', 'Referred to Committee'], ['noted', 'Noted'], ['deferred', 'Deferred']],
  report: [['approved', 'Adopt Report'], ['deferred', 'Deferred']],
  business: [['approved', 'Approved'], ['disapproved', 'Disapproved'], ['deferred', 'Deferred'], ['withdrawn', 'Withdrawn']],
};
export const READING = { first_reading: 1, second_reading: 2, third_reading: 3 };
export const SECTION_STATUS = { first_reading: 'first_reading', committee_reports: 'committee_report', second_reading: 'second_reading', third_reading: 'approved' };
export const SUGGEST = { first_reading: ['calendared'], committee_reports: ['in_committee', 'committee_report'], second_reading: ['committee_report'], third_reading: ['second_reading', 'third_reading'] };

export const ordinal = (n) => { const x = Number(n); if (!x) return String(n ?? ''); const s = ['th', 'st', 'nd', 'rd'], v = x % 100; return `${x}${s[(v - 20) % 10] || s[v] || s[0]}`; };
export const longDate = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '');
export const weekdayDate = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : '');
export const clock = (t) => { if (!t) return ''; const [h, m] = String(t).split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`; };
export const noticeTime = (t) => { if (!t) return ''; const [h, m] = String(t).split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} o'clock in the ${h >= 12 ? 'afternoon' : 'morning'}`; };
