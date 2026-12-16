import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Download, FileText, Printer, Users } from 'lucide-react';
import { api } from '../api/client';
import { Dialog, ErrorMsg, Loading } from '../components/ui';
import { CREED, POSITION_LABEL, SECTIONS, buildAgendaTree, itemText, nestedAgendaItems, noticeTime, ordinal, rid, sortItems, weekdayDate } from '../lib/agendaSections';
import { generateNoticePdf } from '../lib/noticePdf';

const stripHon = (n = '') => n.replace(/^hon\.?\s*/i, '').trim();
const formatHon = (n = '') => {
  const clean = stripHon(n);
  return clean ? `Hon. ${clean.toUpperCase()}` : '';
};

function NestedList({ items }) {
  const groups = [];
  items.forEach((item) => {
    const last = groups[groups.length - 1];
    if (last?.type === item.type) last.items.push(item);
    else groups.push({ type: item.type || '1', items: [item] });
  });
  return groups.map((group, index) => (
    <ol key={`${group.type}-${index}`} type={group.type}>
      {group.items.map((item, itemIndex) => (
        <li key={`${itemIndex}-${item.text}`}>
          {item.text}
          {item.children?.length > 0 && <NestedList items={item.children} />}
        </li>
      ))}
    </ol>
  ));
}

function SingleNotice({ ses, cfg, town, province, recipient, secretary, items, ms, noticeDateOverride }) {
  const by = (k) => items.filter((i) => i.section === k);
  const line = (i) => {
    const children = nestedAgendaItems(i, ms);
    return (
      <li key={i.id} className="notice-agenda-item">
        {itemText(i, ms?.get(rid(i.measure)))}
        {children.length > 0 && <NestedList items={children} />}
      </li>
    );
  };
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

      <ol className="ob letter-list">
        {SECTIONS.reduce((acc, x) => {
          const list = by(x.key);
          if (x.group) {
            let groupObj = acc.find((item) => item.group === x.group);
            if (!groupObj) {
              groupObj = { group: x.group, items: [] };
              acc.push(groupObj);
            }
            groupObj.items.push({ x, list });
          } else {
            acc.push({ x, list });
          }
          return acc;
        }, []).map((entry) => {
          if (entry.group) {
            return (
              <li key={`g${entry.group}`} className="ob-h">
                <b>{entry.group}</b>
                <ol className="ob-sub">
                  {entry.items.map(({ x, list }) => (
                    <Fragment key={x.key}>
                      {x.key === 'second_reading' && <li><b>2. Business for the Day</b></li>}
                      <li className={x.key === 'second_reading' || x.key === 'third_reading' ? 'ob-n' : ''}>
                        <b>{x.num}</b> <b>{x.label}</b>
                        {x.multi && list.length > 0 && <ol className="alpha">{list.map(line)}</ol>}
                      </li>
                    </Fragment>
                  ))}
                </ol>
              </li>
            );
          }
          const { x, list } = entry;
          const fixedNested = !x.multi && list[0] ? nestedAgendaItems(list[0], ms) : [];
          return (
            <li key={x.key}>
              <b>{x.multi ? x.label : (list[0]?.title || x.label)}</b>
              {x.multi && list.length > 0 && <ol>{list.map(line)}</ol>}
              {fixedNested.length > 0 && <NestedList items={fixedNested} />}
              {x.key === 'councilors_creed' && (
                <div className="creed">
                  <h4>THE COUNCILOR'S CREED</h4>
                  {CREED.map((c) => <p key={c}>{c}</p>)}
                </div>
              )}
            </li>
          );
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
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfPreview, setPdfPreview] = useState(null);
  const [pdfErr, setPdfErr] = useState(null);

  useEffect(() => () => {
    if (pdfPreview?.url) URL.revokeObjectURL(pdfPreview.url);
  }, [pdfPreview]);

  const [s, a, st, mem] = useQueries({
    queries: [
      { queryKey: ['notice', 'session', id], queryFn: () => api.item('lt_sessions', id) },
      { queryKey: ['crud', 'lt_agenda_items', { session: { _eq: id } }], queryFn: () => api.items('lt_agenda_items', { filter: { session: { _eq: id } }, sort: 'order_no', limit: -1 }) },
      { queryKey: ['settings'], queryFn: () => api.items('lt_settings') },
      { queryKey: ['notice', 'members'], queryFn: () => api.items('lt_members', { filter: { status: { _eq: 'active' } }, sort: 'sort_order', limit: -1 }) },
    ],
  });

  const ses = s.data?.data;
  const flatItems = sortItems(a.data?.data || []);
  const items = buildAgendaTree(flatItems);
  const mids = [...new Set(flatItems.map((i) => rid(i.measure)).filter(Boolean))].sort();
  const ms = useQuery({
    queryKey: ['notice', 'measures', mids.join(',')],
    enabled: mids.length > 0,
    queryFn: () => api.items('lt_measures', { filter: { id: { _in: mids } }, limit: -1 }),
    select: (r) => new Map(r.data.map((x) => [x.id, x])),
  }).data;

  const allMembers = mem.data?.data || [];
  const recipients = useMemo(() => {
    const list = allMembers.filter((m) => m.position !== 'secretary');
    const orderPos = { vice_mayor: 0, member: 1, ex_officio_lnb: 2, ex_officio_ipmr: 3, ex_officio_sk: 4 };
    return [...list].sort((x, y) => (
      (Number(x.sort_order ?? 999) - Number(y.sort_order ?? 999)) ||
      (orderPos[x.position] ?? 9) - (orderPos[y.position] ?? 9) ||
      x.full_name.localeCompare(y.full_name)
    ));
  }, [allMembers]);

  if ([s, a, st, mem].some((q) => q.isLoading)) return <Loading />;

  const cfg = st.data?.data || {};
  const town = (cfg.lgu_name || 'Municipality of Sta. Cruz').replace(/^municipality of\s*/i, '');
  const province = cfg.province || 'Davao del Sur';
  const secretary = allMembers.find((m) => m.position === 'secretary');

  const shownRecipients = target === 'all'
    ? (recipients.length ? recipients : [{ id: 'default', full_name: 'Sangguniang Bayan Member', position: 'member' }])
    : recipients.filter((r) => r.id === target);

  const buildPdf = async (mode) => {
    setPdfBusy(true);
    setPdfErr(null);
    try {
      const { doc, filename } = await generateNoticePdf({
        ses,
        town,
        province,
        recipients: shownRecipients,
        secretary,
        items,
        ms,
        noticeDateOverride: dateOver,
      });
      if (mode === 'download') {
        doc.save(filename);
      } else {
        const blob = doc.output('blob');
        const url = URL.createObjectURL(blob);
        setPdfPreview({ url, filename });
      }
    } catch (err) {
      setPdfErr(err instanceof Error ? err : new Error('Failed to generate Folio PDF.'));
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <>
      <div className="no-print notice-toolbar">
        <Link className="back-link" style={{ margin: 0 }} to={`/sessions/${id}`}>
          <ArrowLeft size={15} /> Back to session
        </Link>
        <div className="row notice-controls">
          <label className="notice-member-field">
            <Users size={14} />
            <select aria-label="Select member notice" value={target} onChange={(e) => setTarget(e.target.value)}>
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
          <span className="small muted">Folio (8.5&Prime; × 13&Prime;)</span>
          <button className="btn" disabled={pdfBusy} onClick={() => buildPdf('preview')}>
            <FileText size={15} /> {pdfBusy ? 'Building PDF…' : target === 'all' ? `Preview / Print PDF (${shownRecipients.length})` : 'Preview / Print PDF'}
          </button>
          <button className="btn ghost" disabled={pdfBusy} onClick={() => buildPdf('download')}>
            <Download size={15} /> Download PDF
          </button>
          {/* <button className="btn ghost" onClick={() => window.print()} title="Browser HTML print">
            <Printer size={15} /> Print HTML
          </button> */}
        </div>
      </div>
      <ErrorMsg error={pdfErr} />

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
      <Dialog
        open={!!pdfPreview}
        onClose={() => setPdfPreview(null)}
        title="Notice of Session — Folio PDF (8.5&Prime; × 13&Prime;)"
        subtitle="Includes repeating letterhead, Folio margins, and per-page footer pagination. Use the PDF viewer print or download button."
        wide
      >
        {pdfPreview && (
          <>
            <div className="pdf">
              <iframe title="Notice of Session Folio PDF" src={pdfPreview.url} />
            </div>
            <div className="row end" style={{ marginTop: 12 }}>
              <a className="btn" href={pdfPreview.url} download={pdfPreview.filename}>
                <Download size={15} /> Download {pdfPreview.filename}
              </a>
            </div>
          </>
        )}
      </Dialog>
    </>
  );
}
