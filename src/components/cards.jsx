import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, CircleAlert, ClipboardList, FileText, Gavel, MapPin, Percent, ScrollText, Users, Vote, Clock3, Layers } from 'lucide-react';
import { api } from '../api/client';
import { Stat } from './ui';
import { clock } from '../lib/agendaSections';

const rid = (x) => x?.id ?? x;
const nice = (s) => String(s || '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const TONES = ['green', 'blue', 'amber', 'rose', 'teal', 'cyan'];
const tone = (id) => TONES[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length];
const today = () => new Date().toISOString().slice(0, 10);
const count = (c, filter) => api.items(c, { filter, fields: 'id', limit: 1, meta: 'filter_count' }).then((r) => r.meta?.filter_count ?? r.data.length);
const ids = (rows) => rows.map((r) => r.id);
export const initials = (name = '') => name.replace(/^hon\.?\s*/i, '').split(/\s+/).filter((w) => /^[A-Za-zÀ-ÿ]/.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const Actions = ({ to, onEdit, onDelete, label = 'View' }) => <div className="mc-actions"><Link className="link" to={to}>{label}</Link>{onEdit && <button className="link" onClick={onEdit}>Edit</button>}{onDelete && <button className="link" onClick={onDelete}>Delete</button>}</div>;
const Mini = ({ label, value }) => <div><b>{value ?? '–'}</b><span>{label}</span></div>;

/* ---------- Members ---------- */
export async function enrichMembers(rows) {
  const m = ids(rows);
  const [meas, cm, att, mt, terms] = await Promise.all([
    api.items('lt_measures', { filter: { author: { _in: m } }, fields: 'id,author,status', limit: -1 }), api.items('lt_committee_members', { filter: { member: { _in: m } }, fields: 'member,role', limit: -1 }),
    api.items('lt_attendance', { filter: { member: { _in: m } }, fields: 'member,status', limit: -1 }), api.items('lt_member_terms', { filter: { member: { _in: m } }, fields: 'member,term,position', limit: -1 }),
    api.items('lt_terms', { filter: { is_current: { _eq: true } }, limit: 1 }),
  ]);
  const cur = terms.data[0]; const out = {};
  m.forEach((id) => {
    const mm = meas.data.filter((x) => rid(x.author) === id), c = cm.data.filter((x) => rid(x.member) === id), a = att.data.filter((x) => rid(x.member) === id), t = mt.data.filter((x) => rid(x.member) === id);
    out[id] = { authored: mm.length, enacted: mm.filter((x) => ['signed', 'published', 'effective'].includes(x.status)).length, committees: c.length, chairOf: c.filter((x) => x.role === 'chair').length,
      att: a.length ? Math.round((100 * a.filter((x) => ['present', 'late'].includes(x.status)).length) / a.length) : null, position: t.find((x) => rid(x.term) === cur?.id)?.position, term: cur?.name, termsServed: t.length };
  });
  return out;
}
export function MemberCard({ row, stats: s, onEdit, onDelete }) {
  return (
    <article className="mcard">
      <div className="mc-top"><span className={`avatar lg t-${tone(row.id)}`}>{initials(row.full_name)}</span>
        <div><h3><Link to={`/members/${row.id}`}>{row.full_name}</Link></h3><span className="tag">{nice(s?.position || row.position)}</span> {row.status !== 'active' && <span className="tag slate">{row.status}</span>}</div></div>
      <div className="mc-stats"><Mini label="Authored" value={s?.authored} /><Mini label="Enacted" value={s?.enacted} /><Mini label="Committees" value={s?.committees} /><Mini label="Attendance" value={s?.att == null ? null : `${s.att}%`} /></div>
      <p className="muted small">{s?.term ? `Term ${s.term}` : ' '}{s?.termsServed ? ` · ${s.termsServed} term${s.termsServed > 1 ? 's' : ''} served` : ''}{s?.chairOf ? ` · Chairs ${s.chairOf}` : ''}</p>
      <Actions to={`/members/${row.id}`} label="View profile" onEdit={onEdit} onDelete={onDelete} />
    </article>
  );
}
export function MembersInsight() {
  const q = useQuery({ queryKey: ['insight', 'members'], staleTime: 60_000, queryFn: async () => {
    const [active, committees, present, total, terms] = await Promise.all([count('lt_members', { status: { _eq: 'active' } }), count('lt_committees'), count('lt_attendance', { status: { _in: ['present', 'late'] } }), count('lt_attendance'), count('lt_member_terms')]);
    return { active, committees, att: total ? Math.round((100 * present) / total) : null, terms };
  } });
  const d = q.data || {};
  return <div className="stats"><Stat icon={Users} label="Active members" value={d.active ?? '–'} /><Stat icon={Layers} label="Committees" value={d.committees ?? '–'} tone="teal" /><Stat icon={Percent} label="Average attendance" value={d.att == null ? '–' : `${d.att}%`} tone="green" /><Stat icon={ScrollText} label="Term records" value={d.terms ?? '–'} tone="warn" hint="Member × term" /></div>;
}
export function MemberInsight({ id }) {
  const q = useQuery({ queryKey: ['insight', 'member', id], staleTime: 60_000, queryFn: async () => {
    const [authored, enacted, committees, chair, present, total, votes, terms] = await Promise.all([count('lt_measures', { author: { _eq: id } }), count('lt_measures', { author: { _eq: id }, status: { _in: ['signed', 'published', 'effective'] } }),
      count('lt_committee_members', { member: { _eq: id } }), count('lt_committee_members', { member: { _eq: id }, role: { _eq: 'chair' } }), count('lt_attendance', { member: { _eq: id }, status: { _in: ['present', 'late'] } }), count('lt_attendance', { member: { _eq: id } }), count('lt_votes', { member: { _eq: id } }), count('lt_member_terms', { member: { _eq: id } })]);
    return { authored, enacted, committees, chair, att: total ? Math.round((100 * present) / total) : null, votes, terms };
  } });
  const d = q.data || {};
  return <div className="stats"><Stat icon={Gavel} label="Measures authored" value={d.authored ?? '–'} hint={`${d.enacted ?? 0} enacted`} /><Stat icon={Layers} label="Committees" value={d.committees ?? '–'} tone="teal" hint={`Chairs ${d.chair ?? 0}`} /><Stat icon={Percent} label="Attendance" value={d.att == null ? '–' : `${d.att}%`} tone="green" /><Stat icon={Vote} label="Votes cast" value={d.votes ?? '–'} tone="warn" /><Stat icon={ScrollText} label="Terms served" value={d.terms ?? '–'} /></div>;
}

/* ---------- Committees ---------- */
export async function enrichCommittees(rows) {
  const c = ids(rows); const chairs = [...new Set(rows.map((r) => rid(r.chair)).filter(Boolean))];
  const [cm, ref, mem] = await Promise.all([api.items('lt_committee_members', { filter: { committee: { _in: c } }, fields: 'committee,role', limit: -1 }), api.items('lt_referrals', { filter: { committee: { _in: c } }, fields: 'committee,status,date_due', limit: -1 }),
    chairs.length ? api.items('lt_members', { filter: { id: { _in: chairs } }, fields: 'id,full_name', limit: -1 }) : { data: [] }]);
  const out = {};
  c.forEach((id) => { const r = ref.data.filter((x) => rid(x.committee) === id); out[id] = { members: cm.data.filter((x) => rid(x.committee) === id).length, open: r.filter((x) => ['open', 'overdue'].includes(x.status)).length,
    overdue: r.filter((x) => x.status === 'overdue' || (x.status === 'open' && x.date_due < today())).length, reported: r.filter((x) => ['reported', 'closed'].includes(x.status)).length,
    chair: mem.data.find((m) => m.id === rid(rows.find((x) => x.id === id)?.chair))?.full_name }; });
  return out;
}
export function CommitteeCard({ row, stats: s, onEdit, onDelete }) {
  return (
    <article className="mcard">
      <div className="mc-top"><span className={`emblem t-${tone(row.id)}`}>{initials(row.name.replace(/^committee on /i, ''))}</span>
        <div><h3><Link to={`/committees/${row.id}`}>{row.name}</Link></h3><span className="muted small">Chair: {s?.chair || '—'}</span></div></div>
      <div className="mc-stats"><Mini label="Members" value={s?.members} /><Mini label="Open referrals" value={s?.open} /><Mini label="Overdue" value={s?.overdue} /><Mini label="Reported" value={s?.reported} /></div>
      {s?.overdue > 0 && <p className="workflow-note"><CircleAlert size={15} /><span>{s.overdue} referral{s.overdue > 1 ? 's are' : ' is'} past due.</span></p>}
      <Actions to={`/committees/${row.id}`} onEdit={onEdit} onDelete={onDelete} />
    </article>
  );
}
export function CommitteesInsight() {
  const q = useQuery({ queryKey: ['insight', 'committees'], staleTime: 60_000, queryFn: async () => {
    const [n, ref, rep] = await Promise.all([count('lt_committees'), api.items('lt_referrals', { filter: { status: { _in: ['open', 'overdue'] } }, fields: 'status,date_due', limit: -1 }), count('lt_referrals', { status: { _in: ['reported', 'closed'] } })]);
    return { n, open: ref.data.length, overdue: ref.data.filter((x) => x.status === 'overdue' || x.date_due < today()).length, rep };
  } });
  const d = q.data || {};
  return <div className="stats"><Stat icon={Layers} label="Committees" value={d.n ?? '–'} /><Stat icon={ClipboardList} label="Open referrals" value={d.open ?? '–'} tone="warn" /><Stat icon={CircleAlert} label="Overdue" value={d.overdue ?? '–'} tone="bad" hint="Past the due date" /><Stat icon={FileText} label="Reports filed" value={d.rep ?? '–'} tone="green" /></div>;
}
export function CommitteeInsight({ id }) {
  const q = useQuery({ queryKey: ['insight', 'committee', id], staleTime: 60_000, queryFn: async () => {
    const [members, ref, rep, docs] = await Promise.all([count('lt_committee_members', { committee: { _eq: id } }), api.items('lt_referrals', { filter: { committee: { _eq: id }, status: { _in: ['open', 'overdue'] } }, fields: 'status,date_due', limit: -1 }), count('lt_referrals', { committee: { _eq: id }, status: { _in: ['reported', 'closed'] } }), count('lt_documents', { committee: { _eq: id } })]);
    return { members, open: ref.data.length, overdue: ref.data.filter((x) => x.status === 'overdue' || x.date_due < today()).length, rep, docs };
  } });
  const d = q.data || {};
  return <div className="stats"><Stat icon={Users} label="Members" value={d.members ?? '–'} /><Stat icon={ClipboardList} label="Open referrals" value={d.open ?? '–'} tone="warn" /><Stat icon={CircleAlert} label="Overdue" value={d.overdue ?? '–'} tone="bad" /><Stat icon={FileText} label="Reports filed" value={d.rep ?? '–'} tone="green" /><Stat icon={ScrollText} label="Documents" value={d.docs ?? '–'} tone="teal" /></div>;
}

/* ---------- Sessions ---------- */
export async function enrichSessions(rows) {
  const s = ids(rows); const items = await api.items('lt_agenda_items', { filter: { session: { _in: s } }, fields: 'session,result', limit: -1 });
  const out = {}; s.forEach((id) => { const i = items.data.filter((x) => rid(x.session) === id); out[id] = { items: i.length, done: i.filter((x) => x.result !== 'pending').length }; }); return out;
}
export function SessionCard({ row, stats: s, onEdit, onDelete }) {
  const d = new Date(`${String(row.date).slice(0, 10)}T00:00:00`);
  return (
    <article className="mcard">
      <div className="mc-top"><div className="sess-tile"><strong>{d.getDate()}</strong><span>{d.toLocaleString('en', { month: 'short' }).toUpperCase()}</span></div>
        <div><span className={`tag ${row.status === 'completed' ? 'slate' : row.status === 'scheduled' ? 'blue' : ''}`}>{nice(row.status)}</span><h3 style={{ margin: '6px 0 0' }}><Link to={`/sessions/${row.id}`}>{nice(row.type)} Session {row.session_no}</Link></h3></div></div>
      <p className="muted small" style={{ margin: '4px 0' }}><Clock3 size={13} /> {clock(row.start_time) || 'Time to be set'}</p><p className="muted small" style={{ margin: '4px 0' }}><MapPin size={13} /> {row.venue || 'Venue to be set'}</p>
      <div className="mc-stats"><Mini label="Agenda items" value={s?.items} /><Mini label="Taken up" value={s?.done} /></div>
      <Actions to={`/sessions/${row.id}`} label="Open session" onEdit={onEdit} onDelete={onDelete} />
    </article>
  );
}
export function SessionsInsight() {
  const q = useQuery({ queryKey: ['insight', 'sessions'], staleTime: 60_000, queryFn: async () => {
    const [up, done, pub, items] = await Promise.all([count('lt_sessions', { status: { _in: ['scheduled', 'agenda_published', 'ongoing'] } }), count('lt_sessions', { status: { _eq: 'completed' } }), count('lt_sessions', { status: { _eq: 'agenda_published' } }), count('lt_agenda_items')]);
    return { up, done, pub, items };
  } });
  const d = q.data || {};
  return <div className="stats"><Stat icon={CalendarDays} label="Upcoming sessions" value={d.up ?? '–'} /><Stat icon={ScrollText} label="Completed" value={d.done ?? '–'} tone="green" /><Stat icon={FileText} label="Agendas published" value={d.pub ?? '–'} tone="teal" /><Stat icon={ClipboardList} label="Agenda items" value={d.items ?? '–'} tone="warn" /></div>;
}
