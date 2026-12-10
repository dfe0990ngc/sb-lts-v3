import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueries } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Card, PageHeading, fmt } from '../components/ui';
import { isStaff } from '../lib/workflow';

// [collection, kind, date, label, link]
const SRC = [
  ['lt_sessions', 'Session', (r) => r.date, (r) => `Session ${r.session_no}`, (r) => `/sessions/${r.id}`],
  ['lt_events', 'Event', (r) => r.start_at?.slice(0, 10), (r) => r.title, () => '/events'],
  ['lt_referrals', 'Referral due', (r) => r.date_due, () => 'Committee referral due', (r) => `/measures/${r.measure}`],
  ['lt_tasks', 'Task due', (r) => r.due_date, (r) => r.title, () => '/tasks'],
  ['lt_barangay_submissions', 'Review due', (r) => r.review_due, (r) => r.title, () => '/barangay-review'],
];
const COLOR = { Session: 'green', Event: 'blue', 'Referral due': 'amber', 'Task due': 'slate', 'Review due': 'amber' };
const combine = (rs) => rs.flatMap((r, i) => (r.data?.data || []).map((x) => ({ id: `${i}-${x.id}`, date: SRC[i][2](x), kind: SRC[i][1], label: SRC[i][3](x), to: SRC[i][4](x) }))).filter((e) => e.date);
const key = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const iso = () => new Date().toISOString().slice(0, 10);

export default function Calendar() {
  const { role } = useAuth();
  const events = useQueries({ queries: SRC.map(([c]) => ({ queryKey: ['crud', c, null, 'calendar'], queryFn: () => api.items(c, { limit: -1 }), retry: false })), combine });
  const [cur, setCur] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [view, setView] = useState('list'); const today = iso();
  const y = cur.getFullYear(), m = cur.getMonth(), days = new Date(y, m + 1, 0).getDate();
  const by = useMemo(() => events.reduce((a, e) => ((a[e.date] ||= []).push(e), a), {}), [events]);
  const monthList = useMemo(() => Object.entries(by).filter(([d]) => d >= key(y, m, 1) && d <= key(y, m, days)).sort(([a], [b]) => a.localeCompare(b)), [by, y, m, days]);
  const upcoming = useMemo(() => events.filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6), [events, today]);
  const cells = [...Array(cur.getDay()).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]; while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  const go = (n) => setCur(new Date(y, m + n, 1)); const chip = (e) => <Link key={e.id} to={e.to} className={`ev-${COLOR[e.kind]}`}>{e.label}</Link>;
  return (
    <>
      <PageHeading eyebrow={['Operations', 'Calendar']} title="Office calendar" desc="Sessions, hearings and deadlines in one place.">{isStaff(role) && <Link className="btn ghost" to="/events">Manage events</Link>}</PageHeading>
      <div className="cal-toolbar">
        <button className="icon-btn" onClick={() => go(-1)} aria-label="Previous month"><ArrowLeft size={17} /></button>
        <h2 aria-live="polite">{cur.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })}</h2>
        <button className="icon-btn" onClick={() => go(1)} aria-label="Next month"><ArrowRight size={17} /></button>
        <button className="btn ghost sm" onClick={() => setCur(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>Today</button>
        <div className="seg2" role="group" aria-label="View"><button className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} onClick={() => setView('list')}>List</button><button className={view === 'month' ? 'on' : ''} aria-pressed={view === 'month'} onClick={() => setView('month')}>Month</button></div>
      </div>
      <div className="cal-layout">
        <Card>
          {view === 'list' ? (monthList.length ? monthList.map(([d, es]) => (
            <section key={d}><h3>{fmt(d)}{d === today && ' · Today'}</h3><ul className="list">{es.map((e) => <li key={e.id}><span><span className={`tag ev-${COLOR[e.kind]}`}>{e.kind}</span> <Link to={e.to}>{e.label}</Link></span></li>)}</ul></section>)) : <p className="muted">Nothing scheduled this month.</p>)
          : <div className="scroll"><table className="cal"><thead><tr>{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <th key={d}>{d}</th>)}</tr></thead>
            <tbody>{weeks.map((w, i) => <tr key={i}>{w.map((d, j) => { const k = d && key(y, m, d); return <td key={j} className={k === today ? 'today' : ''}>{d && <><b>{d}</b><ul>{(by[k] || []).map((e) => <li key={e.id} className={`ev-${COLOR[e.kind]}`} title={`${e.kind}: ${e.label}`}>{chip(e)}</li>)}</ul></>}</td>; })}</tr>)}</tbody></table></div>}
          <div className="legend">{[['Session', '#338263'], ['Event', '#397d92'], ['Deadline', '#a7741b'], ['Task', '#738381']].map(([l, c]) => <span key={l}><i style={{ background: c }} />{l}</span>)}</div>
        </Card>
        <Card title="Coming up" subtitle="Next on the calendar">
          {upcoming.length ? <ul className="list">{upcoming.map((e) => <li key={e.id}><span className={`ev-date t-${COLOR[e.kind]}`}>{new Date(e.date).toLocaleDateString('en', { day: '2-digit', month: 'short' }).toUpperCase()}</span><span style={{ flex: 1 }}><Link to={e.to}>{e.label}</Link><br /><small className="muted">{e.kind}</small></span></li>)}</ul> : <p className="muted">Nothing coming up.</p>}
        </Card>
      </div>
    </>
  );
}
