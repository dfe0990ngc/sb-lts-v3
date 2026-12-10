import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { Card } from './ui';
import RelSelect from './RelSelect';
import VoteGrid, { Tally, tallyOf } from './VoteGrid';

const ORD = ['', '1st', '2nd', '3rd']; const rid = (x) => x?.id ?? x;
const names = (collection, field, ids) => ({ queryKey: ['votes-all', collection, ids.join(',')], enabled: ids.length > 0, queryFn: () => api.items(collection, { filter: { id: { _in: ids } }, fields: `id,${field}`, limit: -1 }), select: (r) => new Map(r.data.map((x) => [x.id, x[field]])) });
// Measure-level voting: summary of every recorded round, plus (for staff) a vote sheet for any session/reading.
export default function VotesPanel({ measureId, canRecord }) {
  const votes = useQuery({ queryKey: ['crud', 'lt_votes', { measure: { _eq: measureId } }], queryFn: () => api.items('lt_votes', { filter: { measure: { _eq: measureId } }, limit: -1 }), select: (r) => r.data });
  const sids = useMemo(() => [...new Set((votes.data || []).map((v) => rid(v.session)))].sort(), [votes.data]);
  const mids = useMemo(() => [...new Set((votes.data || []).map((v) => rid(v.member)))].sort(), [votes.data]);
  const sNo = useQuery(names('lt_sessions', 'session_no', sids)).data; const mName = useQuery(names('lt_members', 'full_name', mids)).data;
  const [sel, setSel] = useState({ session: '', reading: '1' }); const [sheet, setSheet] = useState(null);
  const sheetSession = useQuery({ queryKey: ['rel-one', 'lt_sessions', sheet?.session], enabled: !!sheet, queryFn: () => api.item('lt_sessions', sheet.session), select: (r) => r.data }).data;
  const rounds = useMemo(() => {
    const g = new Map(); (votes.data || []).forEach((v) => { const k = `${rid(v.session)}|${v.reading_no}`; g.set(k, [...(g.get(k) || []), v]); });
    return [...g.entries()].map(([k, vs]) => { const [s, r] = k.split('|'); return { k, session: s, reading: Number(r), votes: vs }; }).sort((a, b) => a.reading - b.reading);
  }, [votes.data]);
  return (
    <Card title="Votes" subtitle="One round per session and reading. Majority = more Yea than Nay.">
      {rounds.length === 0 && <p className="muted">No votes recorded yet.</p>}
      {rounds.map((r) => (
        <details key={r.k} className="round">
          <summary><b>Session {sNo?.get(r.session) ?? '—'} · {ORD[r.reading]} reading</b> <Tally t={tallyOf(r.votes)} /></summary>
          <ul className="list">{r.votes.map((v) => <li key={v.id}><span>{mName?.get(rid(v.member)) ?? 'Member'}</span><span className={`vchip ${v.vote}`}>{v.vote}</span></li>)}</ul>
          {canRecord && <button className="link" onClick={() => setSheet({ session: r.session, reading: r.reading })}>Edit votes</button>}
        </details>))}
      {canRecord && <form className="row" onSubmit={(e) => { e.preventDefault(); if (sel.session) setSheet({ session: sel.session, reading: Number(sel.reading) }); }}>
        <div style={{ minWidth: 220, flex: 1 }}><RelSelect collection="lt_sessions" labelField="session_no" sub="venue" required value={sel.session} onChange={(v) => setSel({ ...sel, session: v })} /></div>
        <select aria-label="Reading" value={sel.reading} onChange={(e) => setSel({ ...sel, reading: e.target.value })}>{[1, 2, 3].map((n) => <option key={n} value={n}>{ORD[n]} reading</option>)}</select>
        <button className="btn">Record votes</button></form>}
      {sheet && <div className="sheet"><div className="row between"><h3>Vote sheet · Session {sheetSession?.session_no ?? '…'} · {ORD[sheet.reading]} reading</h3><button className="link" onClick={() => setSheet(null)}>Close</button></div>
        <VoteGrid measureId={measureId} sessionId={sheet.session} readingNo={sheet.reading} canEdit={canRecord} /></div>}
    </Card>
  );
}
