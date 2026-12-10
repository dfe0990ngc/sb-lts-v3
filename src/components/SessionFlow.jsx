import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { isStaff } from '../lib/workflow';

const STEPS = [
  ['Build the agenda', 'List every item in the Order of Business: call to order, readings, committee reports and other business.'],
  ['Publish the agenda', 'Members are notified and can read each item before the session.'],
  ['Run the session', 'Open live mode: mark attendance, take items in order, record votes and results.'],
  ['Record and close', 'Complete the session, then upload the approved minutes under Documents.'],
];
// A guided banner: shows where this session is in its lifecycle and offers the one next action.
export default function SessionFlow({ session }) {
  const { role } = useAuth(); const staff = isStaff(role); const sid = session.id; const st = session.status;
  const count = useQuery({ queryKey: ['crud', 'lt_agenda_items', { session: { _eq: sid } }], queryFn: () => api.items('lt_agenda_items', { filter: { session: { _eq: sid } }, sort: 'order_no', limit: -1 }), select: (r) => r.data.length }).data ?? 0;
  const done = [count > 0, ['agenda_published', 'ongoing', 'completed'].includes(st), ['ongoing', 'completed'].includes(st), st === 'completed'];
  const cur = st === 'cancelled' ? -1 : done.findIndex((d) => !d);
  const cta = () => {
    if (!staff || cur < 0) return null;
    if (cur === 0) return <a className="btn light" href="#agenda">Build the agenda <ArrowRight size={15} /></a>;
    if (cur === 1) return <a className="btn light" href="#agenda">Review and publish <ArrowRight size={15} /></a>;
    return <Link className="btn light" to={`/sessions/${sid}/live`}>{st === 'ongoing' ? 'Continue live session' : 'Start live session'} <ArrowRight size={15} /></Link>;
  };
  return (
    <section className="flow-banner" aria-label="Session progress">
      <div>
        <span className="tag">{st === 'cancelled' ? 'Cancelled' : cur === -1 || cur > 3 ? 'Completed' : `Step ${cur + 1} of 4`}</span>
        <h2>{cur >= 0 && cur <= 3 ? STEPS[cur][0] : st === 'cancelled' ? 'Session cancelled' : 'Session complete'}</h2>
        <p>{cur >= 0 && cur <= 3 ? (staff ? STEPS[cur][1] : 'The Secretariat is preparing this session. Published agendas appear below.') : 'Everything for this session is on record below.'}</p>
        <div className="row">{cta()}</div>
      </div>
      <ol className="flow-steps">{STEPS.map(([t], i) => <li key={t} className={done[i] ? 'done' : i === cur ? 'cur' : ''}><span className="n">{done[i] ? '✓' : i + 1}</span><b>{t}</b></li>)}</ol>
    </section>
  );
}
