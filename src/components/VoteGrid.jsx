import { memo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { ErrorMsg, Loading, MemberAvatar } from './ui';

const OPTS = [['yea', 'Yea'], ['nay', 'Nay'], ['abstain', 'Abstain'], ['absent', 'Absent']];
const ORD = ['', '1st', '2nd', '3rd'];
const rid = (x) => x?.id ?? x;
// Simple majority of votes cast (abstentions and absences are not counted). Adjust here if your rules differ.
export const tallyOf = (votes) => {
  const t = { yea: 0, nay: 0, abstain: 0, absent: 0 }; votes.forEach((v) => { t[v.vote] = (t[v.vote] || 0) + 1; });
  t.result = t.yea > t.nay ? 'Carried' : t.yea < t.nay ? 'Failed' : t.yea + t.nay ? 'Tie' : 'No votes'; return t;
};
export const Tally = memo(function Tally({ t }) {
  const total = Math.max(1, t.yea + t.nay + t.abstain + t.absent);
  const tone = { Carried: '#2f855a', Failed: '#c53030', Tie: '#b7791f', 'No votes': '#718096' }[t.result];
  return (
    <span className="tallybox" role="status">
      <span className="tally" aria-hidden="true">{[['yea', '#2f855a'], ['nay', '#c53030'], ['abstain', '#b7791f'], ['absent', '#a0aec0']].map(([k, c]) => <i key={k} style={{ width: `${(t[k] / total) * 100}%`, background: c }} />)}</span>
      <span className="small">Yea {t.yea} · Nay {t.nay} · Abstain {t.abstain} · Absent {t.absent}</span>
      <span className="badge" style={{ '--c': tone }}>{t.result}</span>
    </span>
  );
});

// One-tap vote sheet for a measure in a session reading. Saves each tap (upsert on measure+session+reading+member).
export default memo(function VoteGrid({ measureId, sessionId, readingNo, canEdit }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const members = useQuery({ queryKey: ['live', 'members'], queryFn: () => api.items('lt_members', { filter: { status: { _eq: 'active' } }, sort: 'sort_order', limit: -1 }), select: (r) => r.data });
  const att = useQuery({ queryKey: ['live', sessionId, 'att'], queryFn: () => api.items('lt_attendance', { filter: { session: { _eq: sessionId } }, limit: -1, sort: 'member.sort_order' }), select: (r) => r.data });
  const votes = useQuery({ queryKey: ['votes', measureId, sessionId, readingNo], queryFn: () => api.items('lt_votes', { filter: { measure: { _eq: measureId }, session: { _eq: sessionId }, reading_no: { _eq: readingNo } }, limit: -1 }), select: (r) => r.data });
  const refresh = () => ['votes', 'crud', 'votes-all', 'history'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const ensureVoteHistory = async () => {
    const label = `${ORD[readingNo] || `${readingNo}th`} Reading votes recorded`;
    const existing = (await api.items('lt_measure_history', { filter: { measure: { _eq: measureId }, action_label: { _eq: label } }, limit: 1 }).catch(() => ({ data: [] }))).data;
    if (!existing.length) {
      await api.logHistory({ measure: measureId, action: label, remarks: 'Roll-call voting sheet recorded', user });
    }
  };
  const cast = useMutation({
    onSuccess: refresh,
    mutationFn: async ({ member, vote }) => {
      const row = (votes.data || []).find((v) => rid(v.member) === member);
      const res = row ? await api.update('lt_votes', row.id, { vote }) : await api.create('lt_votes', { measure: measureId, session: sessionId, reading_no: readingNo, member, vote });
      await ensureVoteHistory();
      return res;
    },
  });
  const bulk = useMutation({
    onSuccess: refresh,
    mutationFn: async ({ vote, who }) => {
      const have = new Set((votes.data || []).map((v) => rid(v.member)));
      await Promise.all((members.data || []).filter((m) => !have.has(m.id) && who(m)).map((m) => api.create('lt_votes', { measure: measureId, session: sessionId, reading_no: readingNo, member: m.id, vote })));
      await ensureVoteHistory();
    },
  });
  if (members.isLoading || votes.isLoading) return <Loading />;
  const attOf = new Map((att.data || []).map((a) => [rid(a.member), a.status])); const absentAtt = (m) => ['absent', 'excused'].includes(attOf.get(m.id));
  const byMember = new Map((votes.data || []).map((v) => [rid(v.member), v.vote]));
  const pending = (members.data || []).filter((m) => !byMember.has(m.id)).length; const busy = cast.isPending || bulk.isPending;
  return (
    <div className="votegrid">
      <div className="row between"><Tally t={tallyOf(votes.data || [])} />{pending > 0 && <span className="muted small">{pending} not yet voted</span>}</div>
      {canEdit && <div className="row"><button className="btn ghost" disabled={busy} onClick={() => bulk.mutate({ vote: 'yea', who: (m) => !absentAtt(m) })}>Remaining present → Yea</button>
        <button className="btn ghost" disabled={busy} onClick={() => bulk.mutate({ vote: 'absent', who: absentAtt })}>Absent per attendance</button></div>}
      <ErrorMsg error={cast.error || bulk.error} />
      <ul className="list">{(members.data || []).map((m) => { const cur = byMember.get(m.id); return (
        <li key={m.id} className="vote-row"><span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><MemberAvatar member={m} size="sm" /><span>{m.full_name}{!cur && absentAtt(m) && <small className="muted"> · marked {attOf.get(m.id)}</small>}</span></span>
          <span className="seg" role="group" aria-label={`Vote of ${m.full_name}`}>{OPTS.map(([v, l]) => <button key={v} type="button" className={v} aria-pressed={cur === v} disabled={!canEdit || busy} onClick={() => cast.mutate({ member: m.id, vote: v })}>{l}</button>)}</span></li>); })}</ul>
    </div>
  );
});
