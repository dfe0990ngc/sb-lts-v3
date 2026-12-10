import { Fragment } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Printer } from 'lucide-react';
import { api } from '../api/client';
import { Loading } from '../components/ui';
import { SECTIONS, itemText, letterOf, noticeTime, ordinal, rid, sortItems, weekdayDate } from '../lib/agendaSections';

const CREED = ['I am a Philippine Councilor mandated by law to enact measures and ordinances that redound to the general welfare of my constituents in the pursuit for happiness, peace and prosperity.', 'I believe in public service above self as the guiding principle of my official acts.', 'And, as I tread the pathways of local legislation, may the Almighty guide my mind and heart that I shall be true to my constituents and the Filipino people.'];
const strip = (n = '') => n.replace(/^hon\.?\s*/i, '');

// Printable Notice of Session generated from the agenda (matches the office's format).
export default function NoticePage() {
  const { id } = useParams();
  const [s, a, st, sec] = useQueries({ queries: [
    { queryKey: ['notice', 'session', id], queryFn: () => api.item('lt_sessions', id) },
    { queryKey: ['crud', 'lt_agenda_items', { session: { _eq: id } }], queryFn: () => api.items('lt_agenda_items', { filter: { session: { _eq: id } }, sort: 'order_no', limit: -1 }) },
    { queryKey: ['settings'], queryFn: () => api.items('lt_settings') },
    { queryKey: ['notice', 'secretary'], queryFn: () => api.items('lt_members', { filter: { position: { _eq: 'secretary' } }, limit: 1 }) },
  ] });
  const ses = s.data?.data; const items = sortItems(a.data?.data || []);
  const mids = [...new Set(items.map((i) => rid(i.measure)).filter(Boolean))].sort();
  const ms = useQuery({ queryKey: ['notice', 'measures', mids.join(',')], enabled: mids.length > 0, queryFn: () => api.items('lt_measures', { filter: { id: { _in: mids } }, limit: -1 }), select: (r) => new Map(r.data.map((x) => [x.id, x])) }).data;
  const po = useQuery({ queryKey: ['rel-one', 'lt_members', rid(ses?.presiding_officer)], enabled: !!ses?.presiding_officer, queryFn: () => api.item('lt_members', rid(ses.presiding_officer)), select: (r) => r.data }).data;
  if ([s, a, st, sec].some((q) => q.isLoading)) return <Loading />;
  const cfg = st.data?.data || {}; const town = (cfg.lgu_name || 'Municipality of Sta. Cruz').replace(/^municipality of\s*/i, ''); const secretary = sec.data?.data?.[0];
  const by = (k) => items.filter((i) => i.section === k);
  const line = (i, n) => <li key={i.id}>{itemText(i, ms?.get(rid(i.measure)))}</li>;
  let grp = null;
  return (
    <>
      <div className="no-print row between"><Link className="back-link" to={`/sessions/${id}`}><ArrowLeft size={15} /> Back to session</Link><button className="btn" onClick={() => window.print()}><Printer size={15} /> Print / Save as PDF</button></div>
      <article className="notice">
        <header><p>Republic of the Philippines<br />Province of {cfg.province || 'Davao del Sur'}<br /><b>MUNICIPALITY OF {town.toUpperCase()}</b><br />-oOo-</p><p className="office">OFFICE OF THE SANGGUNIANG BAYAN</p></header>
        <h1>NOTICE OF SESSION</h1><p className="num">Number <u>{ses.session_no}</u></p>
        <p>{new Date(`${(ses.notice_date || new Date().toISOString()).slice(0, 10)}T00:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
        <p><b>Hon. {strip(po?.full_name || '').toUpperCase()}</b><br />Municipal Vice-Mayor<br />{town}, {cfg.province || 'Davao del Sur'}</p>
        <p>Ma'am/Sir:</p>
        <p>Please be informed that the <b>{ordinal(ses.session_no)} {String(ses.type).replace(/_/g, ' ').toUpperCase()} SESSION</b> of the Sangguniang Bayan of {town} will be held on <b><u>{weekdayDate(ses.date)}</u> at exactly {noticeTime(ses.start_time)}</b> at the <b>{ses.venue}</b>.</p>
        <p>The Order of Business is as follows:</p>
        <ol className="ob">
          {SECTIONS.map((x) => { const out = []; const list = by(x.key);
            if (x.group && x.group !== grp) { grp = x.group; out.push(<li key={`g${x.group}`} className="ob-h"><b>{letterOf(x)})</b> <b>{x.group}</b></li>); }
            if (x.key === 'second_reading') out.push(<li key="bfd" className="ob-s"><b>2. Business for the Day</b></li>);
            const lead = x.group ? <span className="ob-s"><b>{x.num}</b> <b>{x.label}</b></span> : <><b>{letterOf(x)})</b> <b>{x.multi ? x.label : (list[0]?.title || x.label)}</b></>;
            out.push(<Fragment key={x.key}><li className={x.group ? 'ob-n' : ''}>{lead}
              {x.multi && list.length > 0 && <ol className={x.group ? 'alpha' : ''}>{list.map(line)}</ol>}
              {x.key === 'councilors_creed' && <div className="creed"><h4>THE COUNCILOR'S CREED</h4>{CREED.map((c) => <p key={c}>{c}</p>)}</div>}</li></Fragment>);
            return out; })}
        </ol>
        <p>Your honor's presence is highly enjoined.</p>
        <p>Very truly yours,</p>
        <p className="sign"><b>{(secretary?.full_name || '').toUpperCase()}</b><br />Secretary to the Sanggunian</p>
      </article>
    </>
  );
}
