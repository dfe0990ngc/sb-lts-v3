import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Circle, CircleDot } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Card, Dialog, ErrorMsg, Loading, StatusBadge } from '../components/ui';
import RelSelect from '../components/RelSelect';
import VoteGrid from '../components/VoteGrid';
import { ACTIONS, READING, SECTION_STATUS, itemText, rid, secOf, sortItems, tag, clock, longDate } from '../lib/agendaSections';
import { nextSteps } from '../lib/workflow';

const ATT = ['present', 'absent', 'excused', 'late'];
const RES = { approved: 'passed', referred: 'referred', deferred: 'deferred' };
const nice = (s) => String(s || '').replace(/_/g, ' ');
const plus = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

// Live mode: take the Order of Business in sequence. Attendance and quorum first, then each item: record votes if needed, choose the result.
export default function LiveSession() {
  const { id } = useParams(); const { user } = useAuth(); const qc = useQueryClient();
  const [note, setNote] = useState(''); const [focus, setFocus] = useState(null); const [votes, setVotes] = useState(false); const [rem, setRem] = useState(''); const [refer, setRefer] = useState(null); const [due, setDue] = useState({ committee: '', date: plus(15) });
  const [s, att, agenda, members] = useQueries({ queries: [
    { queryKey: ['live', id, 'session'], queryFn: () => api.item('lt_sessions', id) },
    { queryKey: ['live', id, 'att'], queryFn: () => api.items('lt_attendance', { filter: { session: { _eq: id } }, limit: -1 }) },
    { queryKey: ['live', id, 'agenda'], queryFn: () => api.items('lt_agenda_items', { filter: { session: { _eq: id } }, sort: 'order_no', limit: -1 }) },
    { queryKey: ['live', 'members'], queryFn: () => api.items('lt_members', { filter: { status: { _eq: 'active' } }, limit: -1 }) },
  ] });
  const mids = [...new Set((agenda.data?.data || []).map((i) => rid(i.measure)).filter(Boolean))].sort();
  const measures = useQuery({ queryKey: ['live', 'measures', mids.join(',')], enabled: mids.length > 0, queryFn: () => api.items('lt_measures', { filter: { id: { _in: mids } }, fields: '*,author.full_name,author.user', limit: -1 }) });
  const act = useMutation({ mutationFn: (fn) => fn(), onSuccess: () => ['live', 'crud', 'measures', 'measure', 'history', 'insight', 'crud-enrich'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })) });
  if ([s, att, agenda, members].some((q) => q.isLoading) || (mids.length > 0 && measures.isLoading)) return <Loading />;
  const ses = s.data.data, rows = att.data.data, items = sortItems(agenda.data.data), ms = measures.data?.data || [], all = members.data.data;
  const attOf = new Map(rows.map((a) => [rid(a.member), a.status]));
  const base = all.filter((m) => ['member', 'vice_mayor'].includes(m.position)); const need = Math.floor(base.length / 2) + 1;
  const present = base.filter((m) => ['present', 'late'].includes(attOf.get(m.id))).length; const quorum = present >= need;
  const cur = items.find((i) => i.id === focus) || items.find((i) => i.result === 'pending'); const idx = cur ? items.indexOf(cur) : -1;
  const done = items.filter((i) => i.result !== 'pending').length; const sec = cur ? secOf(cur.section) : null; const m = cur && ms.find((x) => x.id === rid(cur.measure));

  const mark = (member, status) => act.mutate(async () => { const r = rows.find((a) => rid(a.member) === member); return r ? api.update('lt_attendance', r.id, { status }) : api.create('lt_attendance', { session: id, member, status }); });
  const setStatus = (status) => act.mutate(() => api.update('lt_sessions', id, { status }));
  const record = (item, result) => act.mutate(async () => {
    const sc = secOf(item.section); const meas = ms.find((x) => x.id === rid(item.measure));
    await api.update('lt_agenda_items', item.id, { result, remarks: rem || item.remarks || null });
    let msg = 'Saved.';
    if (meas) {
      const n = READING[item.section]; const passed = result === 'approved' || (sc.kind === 'first' && result === 'referred'); const to = SECTION_STATUS[item.section];
      if (n && RES[result]) await api.create('lt_measure_readings', { measure: meas.id, reading_no: n, session: id, result: RES[result] });
      if (to && passed && nextSteps(meas).includes(to)) { await api.advanceMeasure({ m: meas, to, remarks: `Session ${ses.session_no}`, user }); msg = `${meas.reference_no} advanced to ${nice(to)}.`; }
      else msg = `Saved for ${meas.reference_no}. Status unchanged (${passed ? 'not at the matching stage' : 'not a passing result'}).`;
      if (sc.kind === 'first' && result === 'referred') setRefer({ m: meas, item });
    }
    setNote(msg); setRem(''); setFocus(null); setVotes(false);
  });
  const doRefer = (e) => { e.preventDefault(); act.mutate(async () => {
    await api.create('lt_referrals', { measure: refer.m.id, committee: due.committee, date_referred: plus(0), date_due: due.date, recommendation: 'pending', status: 'open' });
    const fresh = (await api.item('lt_measures', refer.m.id, { fields: '*,author.full_name,author.user' })).data;
    if (nextSteps(fresh).includes('in_committee')) await api.advanceMeasure({ m: fresh, to: 'in_committee', remarks: `Referred in Session ${ses.session_no}`, user });
    setNote(`${refer.m.reference_no} referred to committee.`); setRefer(null);
  }); };
  return (
    <>
      <div className="page-heading"><div><div className="eyebrow">Operations › Sessions › Live</div><h1>Live: {nice(ses.type)} Session {ses.session_no}</h1>
        <p>{longDate(ses.date)} · {clock(ses.start_time)} · {ses.venue}. Take the Order of Business in sequence: confirm the quorum, then work through each item.</p></div>
        <div className="heading-actions">{ses.status !== 'ongoing' && ses.status !== 'completed' && <button className="btn" onClick={() => setStatus('ongoing')}>Start session</button>}
          {ses.status === 'ongoing' && <button className="btn ghost" onClick={() => setStatus('completed')}>Complete session</button>}<Link className="btn ghost" to={`/sessions/${id}`}>Back to session</Link></div></div>
      <ErrorMsg error={act.error} />{note && <p role="status" className="workflow-note ok"><Check size={16} /><span>{note}</span></p>}
      <div className="live-grid">
        <Card title="Order of Business" subtitle={`${done} of ${items.length} taken up`} className="live-list">
          <div className="status-progress" style={{ width: '100%', marginBottom: 10 }} aria-hidden="true"><div className="line"><div style={{ width: `${items.length ? (done / items.length) * 100 : 0}%` }} /></div></div>
          <ol className="live-items">{items.map((i) => { const sc = secOf(i.section); const on = cur?.id === i.id; return (
            <li key={i.id}><button className={on ? 'on' : ''} aria-current={on ? 'step' : undefined} onClick={() => { setFocus(i.id); setVotes(false); }}>
              <span className={`st ${i.result !== 'pending' ? 'ok' : ''}`}>{i.result !== 'pending' ? <Check size={13} /> : on ? <CircleDot size={13} /> : <Circle size={13} />}</span>
              <span><b>{tag(sc)}</b> {sc.multi ? `${sc.label}: ` : ''}{sc.multi ? itemText(i, ms.find((x) => x.id === rid(i.measure))).slice(0, 70) : sc.label}</span></button></li>); })}
            {!items.length && <li className="muted small">No agenda items. Build the agenda on the session page.</li>}</ol>
        </Card>
        <div>
          <Card title="Attendance and quorum" subtitle="Tap each member's status. A majority of the members must be present."
            actions={<span className={`badge`} style={{ '--c': quorum ? '#2f855a' : '#b7791f' }}>{quorum ? 'Quorum met' : 'No quorum'} · {present}/{need} needed</span>}>
            <details open={!quorum}><summary className="link">{quorum ? 'Show attendance' : 'Mark attendance'}</summary>
              <ul className="list">{all.map((x) => { const c = attOf.get(x.id); return (
                <li key={x.id}><span>{x.full_name} <small className="muted">{nice(x.position)}</small></span><span className="seg" role="group" aria-label={`Attendance for ${x.full_name}`}>{ATT.map((a) => <button key={a} className={a === 'present' || a === 'late' ? 'yea' : 'absent'} aria-pressed={c === a} onClick={() => mark(x.id, a)}>{a}</button>)}</span></li>); })}</ul></details>
          </Card>
          {cur ? (
            <Card title={`${tag(sec)} ${sec.label}`} subtitle={`Item ${idx + 1} of ${items.length}${cur.result !== 'pending' ? ` · currently ${cur.result}` : ''}`}>
              <p className="lead">{itemText(cur, m)}</p>
              {m && <p><Link to={`/measures/${m.id}`}>{m.reference_no}</Link> <StatusBadge code={m.status} /></p>}
              {sec.kind === 'rollcall' && <p className={`workflow-note ${quorum ? 'ok' : ''}`}><Check size={16} /><span>{quorum ? `Quorum is present (${present} of ${base.length} members).` : `Quorum not yet present: ${present} of ${need} needed.`}</span></p>}
              {sec.key === 'councilors_creed' && <p className="muted small">The Councilor's Creed is recited by all members.</p>}
              <label>Remarks (optional)<textarea rows={2} value={rem} onChange={(e) => setRem(e.target.value)} /></label>
              <div className="row">{ACTIONS[sec.kind].map(([r, l]) => <button key={r} className="btn" disabled={act.isPending || (sec.kind === 'rollcall' && !quorum && false)} onClick={() => record(cur, r)}>{l}</button>)}
                {m && <button className="btn ghost" aria-expanded={votes} onClick={() => setVotes((v) => !v)}>{votes ? 'Hide votes' : 'Record votes'}</button>}</div>
              {m && votes && <VoteGrid measureId={m.id} sessionId={id} readingNo={READING[cur.section] ?? 3} canEdit />}
            </Card>
          ) : (
            <Card title="All items taken up"><p>{items.length ? 'The Order of Business is complete.' : 'There are no agenda items yet.'}</p>
              <div className="row">{ses.status === 'ongoing' && <button className="btn" onClick={() => setStatus('completed')}>Complete session</button>}<Link className="btn ghost" to="/documents">Upload the minutes</Link></div></Card>
          )}
        </div>
      </div>
      <Dialog open={!!refer} onClose={() => setRefer(null)} title="Refer to committee">
        {refer && <form className="form" onSubmit={doRefer}>
          <p className="span2 muted small">{refer.m.reference_no} — {refer.m.title}</p>
          <label>Committee *<RelSelect collection="lt_committees" labelField="name" required value={due.committee} onChange={(v) => setDue({ ...due, committee: v })} /></label>
          <label>Report due *<input type="date" required value={due.date} onChange={(e) => setDue({ ...due, date: e.target.value })} /></label>
          <ErrorMsg error={act.error} />
          <div className="row end"><button type="button" className="btn ghost" onClick={() => setRefer(null)}>Skip for now</button><button className="btn" disabled={act.isPending || !due.committee}>Create referral</button></div>
        </form>}
      </Dialog>
    </>
  );
}
