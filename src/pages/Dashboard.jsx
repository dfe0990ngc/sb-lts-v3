import { memo, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, CircleAlert, ClipboardList, FolderOpen, Gavel, ScrollText, Sparkles, Clock3, Plus } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useMeasures, useTasks } from '../api/hooks';
import { Card, Loading, PageHeading, Stat, StatusBadge, fmt } from '../components/ui';
import { isFinal, isMember, isStaff } from '../lib/workflow';

const Bars = memo(function Bars({ counts }) {
  const max = Math.max(1, ...counts.map(([, n]) => n));
  return counts.length ? <ul className="bars">{counts.map(([s, n]) => <li key={s}><StatusBadge code={s} /><span className="bar"><i style={{ width: `${(n / max) * 100}%` }} /></span><b>{n}</b></li>)}</ul> : <p className="muted">No data yet.</p>;
});
const List = memo(function List({ items, empty }) {
  return items.length ? <ul className="list">{items.map((m) => <li key={m.id}><Link to={`/measures/${m.id}`}>{m.reference_no} — {m.title}</Link><StatusBadge code={m.status} /></li>)}</ul> : <p className="muted">{empty}</p>;
});
const Monthly = memo(function Monthly({ ms }) {
  const rows = useMemo(() => Array.from({ length: 6 }, (_, i) => {
    const n = new Date(), d = new Date(n.getFullYear(), n.getMonth() - 5 + i, 1), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    return { k, label: d.toLocaleDateString('en-PH', { month: 'short' }), filed: ms.filter((m) => m.date_filed?.slice(0, 7) === k).length, enacted: ms.filter((m) => (m.date_effective || m.date_signed || m.date_approved)?.slice(0, 7) === k).length };
  }), [ms]);
  const max = Math.max(1, ...rows.flatMap((r) => [r.filed, r.enacted]));
  return <ul className="bars" aria-label="Filed versus enacted per month">{rows.map((r) => <li key={r.k}><span>{r.label}</span><span><span className="bar"><i style={{ width: `${(r.filed / max) * 100}%` }} /></span><span className="bar alt" style={{ marginTop: 3 }}><i style={{ width: `${(r.enacted / max) * 100}%` }} /></span></span><b>{r.filed}/{r.enacted}</b></li>)}<li className="muted small"><span /><span>Filed / Enacted</span></li></ul>;
});
const Quick = ({ items }) => <Card className="quick-panel" title="Make the next move" subtitle="Common actions for your role">{items.map(([to, label, Icon]) => <Link key={to + label} to={to} className="qa"><Icon size={16} /> {label}</Link>)}</Card>;

export default function Dashboard() {
  const { user, role } = useAuth();
  const { data: ms = [], isLoading } = useMeasures();
  const staff = isStaff(role), mem = isMember(role);
  const { data: tasks = [] } = useTasks(staff || mem);
  const sessions = useQuery({ queryKey: ['crud', 'lt_sessions', null], queryFn: () => api.items('lt_sessions', { sort: '-date', limit: -1 }), select: (r) => r.data });
  const act = useQuery({ queryKey: ['activity-recent'], enabled: role === 'auditor', queryFn: () => api.items('directus_activity', { sort: '-timestamp', limit: 10 }), select: (r) => r.data });
  const next = useMemo(() => { const t = new Date().toISOString().slice(0, 10); return (sessions.data || []).filter((s) => s.date >= t && !['cancelled', 'completed'].includes(s.status)).sort((a, b) => a.date.localeCompare(b.date))[0]; }, [sessions.data]);
  const v = useMemo(() => {
    const by = {}; ms.forEach((m) => { by[m.status] = (by[m.status] || 0) + 1; });
    const today = new Date().toISOString().slice(0, 10), mine = ms.filter((m) => m.author?.user === user.id);
    return {
      counts: Object.entries(by).sort((a, b) => b[1] - a[1]), active: ms.filter((m) => !isFinal(m.status)),
      action: ms.filter((m) => ['filed', 'under_review'].includes(m.status)), transmittal: ms.filter((m) => m.status === 'approved'), signature: ms.filter((m) => m.status === 'transmitted'),
      overdue: ms.filter((m) => m.target_date && m.target_date < today && !isFinal(m.status)), mine, attention: mine.filter((m) => ['draft', 'returned'].includes(m.status)),
      approval: ms.filter((m) => ['third_reading', 'approved'].includes(m.status)), enacted: ms.filter((m) => ['signed', 'published', 'effective'].includes(m.status)).length,
      myTasks: tasks.filter((t) => t.assigned_user === user.id), latest: [...ms].filter((m) => m.status !== 'draft').sort((a, b) => String(b.date_filed).localeCompare(String(a.date_filed))).slice(0, 8),
    };
  }, [ms, tasks, user.id]);
  if (isLoading) return <Loading />;
  const taskList = (rows) => (rows.length ? <ul className="list">{rows.map((t) => <li key={t.id}>{t.title}<span className="muted small">due {fmt(t.due_date)}</span></li>)}</ul> : <p className="muted">All clear.</p>);
  const d = next && new Date(next.date);
  const nextCard = (
    <Card title="Next session" subtitle={next ? undefined : 'Nothing scheduled yet'}>{next && <div className="row" style={{ alignItems: 'flex-start', gap: 16 }}>
      <div className="sess-tile"><strong>{d.getDate()}</strong><span>{d.toLocaleString('en', { month: 'short' }).toUpperCase()}</span></div>
      <div><span className="tag">{next.status.replace(/_/g, ' ')}</span><h3 style={{ fontSize: 16, margin: '8px 0 6px' }}>Session {next.session_no}</h3><p className="muted small"><Clock3 size={13} /> {next.venue || 'Venue to be set'}</p>
        <Link className="btn sm" to={`/sessions/${next.id}`}>{staff ? 'Prepare the session' : 'View agenda'} <ArrowRight size={14} /></Link></div></div>}</Card>
  );
  return (
    <>
      <PageHeading eyebrow={['Workspace', 'Overview']} title={`Good day, ${user.first_name}`} desc="Here is what needs attention, and where each measure stands.">
        {(staff || mem) && <Link className="btn" to="/measures?new=1"><Plus size={16} /> New proposal</Link>}</PageHeading>
      {staff && <>
        <div className="stats"><Stat icon={ClipboardList} label="Needs action" value={v.action.length} tone="warn" to="/measures" hint="Filed or under review" /><Stat icon={Gavel} label="Awaiting transmittal" value={v.transmittal.length} hint="Approved, not yet sent to the Mayor" /><Stat icon={ScrollText} label="Awaiting signature" value={v.signature.length} tone="teal" /><Stat icon={CircleAlert} label="Overdue" value={v.overdue.length} tone="bad" hint="Past target date" /></div>
        <div className="grid2">{nextCard}<Card title="Needs action"><List items={[...v.action, ...v.transmittal, ...v.signature]} empty="Nothing waiting." /></Card>
          <Card title="Measures by stage"><Bars counts={v.counts} /></Card><Card title="Overdue"><List items={v.overdue} empty="No overdue measures." /></Card>
          <Card title="Pending actions">{taskList(tasks)}</Card><Quick items={[['/documents', 'Upload a document', FolderOpen], ['/sessions', 'Build an agenda', CalendarDays], ['/measures?new=1', 'Start a new intake', ClipboardList]]} /></div></>}
      {mem && <>
        <div className="stats"><Stat icon={Gavel} label="My measures" value={v.mine.length} to="/measures" /><Stat icon={CircleAlert} label="Drafts / returned" value={v.attention.length} tone="warn" hint="Need your action" /><Stat icon={ClipboardList} label="My tasks" value={v.myTasks.length} to="/tasks" tone="teal" /><Stat icon={ScrollText} label="Active (all)" value={v.active.length} tone="green" /></div>
        <div className="grid2"><Card title="Needs your attention" subtitle="Submit drafts, revise returned measures"><List items={v.attention} empty="Nothing to submit or revise." /></Card>{nextCard}
          <Card title="My measures"><List items={v.mine} empty="You have not proposed any measure yet." /></Card><Card title="Pending actions">{taskList(v.myTasks)}</Card>
          <Quick items={[['/measures?new=1', 'Propose a measure', Plus], ['/measures', 'Track my measures', Gavel], ['/calendar', 'See upcoming sessions', CalendarDays]]} /></div></>}
      {role === 'presiding_officer' && <>
        <div className="stats"><Stat icon={Gavel} label="Filed" value={ms.filter((m) => m.date_filed).length} /><Stat icon={ScrollText} label="Enacted" value={v.enacted} tone="green" /><Stat icon={ClipboardList} label="Active" value={v.active.length} tone="teal" /><Stat icon={CircleAlert} label="Awaiting approval" value={v.approval.length} tone="warn" /></div>
        <div className="grid2">{nextCard}<Card title="Awaiting your approval"><List items={v.approval} empty="Nothing awaiting approval." /></Card><Card title="Filed vs enacted (6 months)"><Monthly ms={ms} /></Card><Card title="Pending by stage"><Bars counts={v.counts} /></Card></div></>}
      {role === 'auditor' && <>
        <div className="stats"><Stat icon={Gavel} label="Total measures" value={ms.length} /><Stat icon={ClipboardList} label="Active" value={v.active.length} tone="teal" /><Stat icon={ScrollText} label="Enacted" value={v.enacted} tone="green" /><Stat icon={CircleAlert} label="Overdue" value={v.overdue.length} tone="bad" /></div>
        <div className="grid2"><Card title="Measures by stage"><Bars counts={v.counts} /></Card><Card title="Recent activity" actions={<Link to="/audit">Full audit trail</Link>}>{act.data?.length ? <ul className="list">{act.data.map((a) => <li key={a.id}><span>{a.action} · {a.collection}</span><span className="muted small">{fmt(a.timestamp)}</span></li>)}</ul> : <p className="muted">No recent activity.</p>}</Card></div></>}
      {role === 'visitor' && <div className="grid2"><Card title="Latest legislative measures"><List items={v.latest} empty="No public measures yet." /></Card>{nextCard}
        <Quick items={[['/calendar', 'Session calendar', CalendarDays], ['/documents', 'Public documents', FolderOpen], ['/ordinances', 'Ordinances', ScrollText]]} /></div>}
    </>
  );
}
