import { Fragment, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Printer, Users } from 'lucide-react';
import { api } from '../api/client';
import { Loading } from '../components/ui';
import { CREED, POSITION_LABEL, SECTIONS, itemText, letterOf, noticeTime, ordinal, rid, sortItems, weekdayDate } from '../lib/agendaSections';

const stripHon = (n = '') => n.replace(/^hon\.?\s*/i, '').trim();
const formatHon = (n = '') => {
  const clean = stripHon(n);
  return clean ? `Hon. ${clean.toUpperCase()}` : '';
};

function SingleNotice({ ses, cfg, town, province, recipient, secretary, items, ms, noticeDateOverride }) {
  const by = (k) => items.filter((i) => i.section === k);
  const line = (i) => <li key={i.id}>{itemText(i, ms?.get(rid(i.measure)))}</li>;
  let grp = null;
  const nDate = noticeDateOverride || (ses.notice_date || new Date().toISOString()).slice(0, 10);
  const formattedDate = new Date(`${nDate}T00:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const salutation = recipient?.salutation ? `${recipient.salutation}:` : "Ma'am/Sir:";
  const posTitle = POSITION_LABEL[recipient?.position] || 'Sangguniang Bayan Member';

  return (
    <article className="notice">
      <header className="notice-head">
        <img className="notice-seal" src="/assets/aistudio/SB_LOGO_WITH_BANNER_e358e633.png" alt="Sangguniang Bayan Seal" />
        <div className="notice-head-text">
          <p>Republic of the Philippines</p>
          <p>Province of {province}</p>
          <p className="muni">MUNICIPALITY OF {town.toUpperCase()}</p>
          <p>-oOo-</p>
          <p className="office">OFFICE OF THE SANGGUNIANG BAYAN</p>
        </div>
        <div aria-hidden="true" />
      </header>

      <h1>NOTICE OF SESSION</h1>
      <p className="num">Number <u>{ses.session_no}</u></p>

      <p>{formattedDate}</p>

      <div className="addressee">
        <strong>{formatHon(recipient?.full_name || 'Sangguniang Bayan Member')}</strong><br />
        {posTitle}<br />
        {town}, {province}
      </div>

      <p><b>{salutation}</b></p>

      <p className="body-p">
        Please be informed that the <b>{ordinal(ses.session_no)} {String(ses.type || 'regular').replace(/_/g, ' ').toUpperCase()} SESSION</b> of the Sangguniang Bayan of {town} will be held on{' '}
        <b><u>{weekdayDate(ses.date)}</u> at exactly {noticeTime(ses.start_time) || '1:00 o\'clock in the afternoon'}</b> at the <b>{ses.venue || 'SB Session Hall'}</b>.
      </p>

      <p>The Order of Business is as follows:</p>

      <ol className="ob">
        {SECTIONS.map((x) => {
          const out = [];
          const list = by(x.key);
          if (x.group && x.group !== grp) {
            grp = x.group;
            out.push(<li key={`g${x.group}`} className="ob-h"><b>{letterOf(x)})</b> <b>{x.group}</b></li>);
          }
          if (x.key === 'second_reading') out.push(<li key="bfd" className="ob-n"><b>2. Business for the Day</b></li>);
          const lead = x.group
            ? <span className={x.key === 'second_reading' || x.key === 'third_reading' ? 'ob-n' : ''}><b>{x.num}</b> <b>{x.label}</b></span>
            : <><b>{letterOf(x)})</b> <b>{x.multi ? x.label : (list[0]?.title || x.label)}</b></>;
          out.push(
            <Fragment key={x.key}>
              <li className={x.group ? 'ob-n' : ''}>
                {lead}
                {x.multi && list.length > 0 && <ol className={x.group ? 'alpha' : ''}>{list.map(line)}</ol>}
                {x.key === 'councilors_creed' && (
                  <div className="creed">
                    <h4>THE COUNCILOR'S CREED</h4>
                    {CREED.map((c) => <p key={c}>{c}</p>)}
                  </div>
                )}
              </li>
            </Fragment>
          );
          return out;
        })}
      </ol>

      <p>Your honor's presence is highly enjoined.</p>
      <p>Very truly yours,</p>

      <p className="sign">
        <b>{(secretary?.full_name || 'Secretary to the Sanggunian').toUpperCase()}</b><br />
        Secretary to the Sanggunian
      </p>

      <footer className="notice-foot">
        Notice of Session · Session No. {ses.session_no} · {recipient?.full_name || 'Member Copy'}
      </footer>
    </article>
  );
}

// Printable Notice of Session per member generated from the agenda (matches Sta. Cruz SB format).
export default function NoticePage() {
  const { id } = useParams();
  const [target, setTarget] = useState('all');
  const [dateOver, setDateOver] = useState('');

  const [s, a, st, mem] = useQueries({
    queries: [
      { queryKey: ['notice', 'session', id], queryFn: () => api.item('lt_sessions', id) },
      { queryKey: ['crud', 'lt_agenda_items', { session: { _eq: id } }], queryFn: () => api.items('lt_agenda_items', { filter: { session: { _eq: id } }, sort: 'order_no', limit: -1 }) },
      { queryKey: ['settings'], queryFn: () => api.items('lt_settings') },
      { queryKey: ['notice', 'members'], queryFn: () => api.items('lt_members', { filter: { status: { _eq: 'active' } }, sort: 'full_name', limit: -1 }) },
    ],
  });

  const ses = s.data?.data;
  const items = sortItems(a.data?.data || []);
  const mids = [...new Set(items.map((i) => rid(i.measure)).filter(Boolean))].sort();
  const ms = useQuery({
    queryKey: ['notice', 'measures', mids.join(',')],
    enabled: mids.length > 0,
    queryFn: () => api.items('lt_measures', { filter: { id: { _in: mids } }, limit: -1 }),
    select: (r) => new Map(r.data.map((x) => [x.id, x])),
  }).data;

  const allMembers = mem.data?.data || [];
  const recipients = useMemo(() => {
    const list = allMembers.filter((m) => m.position !== 'secretary');
    const orderPos = { vice_mayor: 0, member: 1, ex_officio_abc: 2, ex_officio_sk: 3 };
    return [...list].sort((x, y) => (orderPos[x.position] ?? 9) - (orderPos[y.position] ?? 9) || x.full_name.localeCompare(y.full_name));
  }, [allMembers]);

  if ([s, a, st, mem].some((q) => q.isLoading)) return <Loading />;

  const cfg = st.data?.data || {};
  const town = (cfg.lgu_name || 'Municipality of Sta. Cruz').replace(/^municipality of\s*/i, '');
  const province = cfg.province || 'Davao del Sur';
  const secretary = allMembers.find((m) => m.position === 'secretary');

  const shownRecipients = target === 'all'
    ? (recipients.length ? recipients : [{ id: 'default', full_name: 'Sangguniang Bayan Member', position: 'member' }])
    : recipients.filter((r) => r.id === target);

  return (
    <>
      <div className="no-print notice-toolbar">
        <Link className="back-link" style={{ margin: 0 }} to={`/sessions/${id}`}>
          <ArrowLeft size={15} /> Back to session
        </Link>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
            <Users size={14} />
            <select aria-label="Select member notice" value={target} onChange={(e) => setTarget(e.target.value)} style={{ width: 'auto', minHeight: 36 }}>
              <option value="all">All active members ({recipients.length} notices)</option>
              {recipients.map((m) => (
                <option key={m.id} value={m.id}>{m.full_name} ({POSITION_LABEL[m.position] || 'Member'})</option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
            <span className="small muted">Notice date:</span>
            <input type="date" value={dateOver || (ses.notice_date || '').slice(0, 10)} onChange={(e) => setDateOver(e.target.value)} style={{ width: 'auto', minHeight: 36 }} />
          </label>
          <button className="btn" onClick={() => window.print()}>
            <Printer size={15} /> {target === 'all' ? `Print all (${shownRecipients.length})` : 'Print / Save as PDF'}
          </button>
        </div>
      </div>

      <div className="notice-stack">
        {shownRecipients.map((recipient) => (
          <SingleNotice
            key={recipient.id}
            ses={ses}
            cfg={cfg}
            town={town}
            province={province}
            recipient={recipient}
            secretary={secretary}
            items={items}
            ms={ms}
            noticeDateOverride={dateOver}
          />
        ))}
      </div>
    </>
  );
}
