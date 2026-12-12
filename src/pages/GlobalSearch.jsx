import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueries } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Card, ErrorMsg, Loading, MemberAvatar, PageHeading, StatusBadge, fmt } from '../components/ui';
import { useDebounced } from '../lib/hooks';
import { buildDirectusSearchFilter, searchSnippet, tokenizeSearch } from '../lib/search';
import { clock } from '../lib/agendaSections';

const ALL = ['administrator', 'secretariat', 'presiding_officer', 'member', 'committee_chair', 'auditor', 'visitor'];
const INT = ALL.filter((r) => r !== 'visitor');
const STAFF = ['administrator', 'secretariat'];

const SOURCES = [
  {
    key: 'measures',
    label: 'Measures',
    collection: 'lt_measures',
    roles: ALL,
    fields: 'id,reference_no,title,summary,type,status,priority,date_filed,sp_resolution_no,sp_action,author.id,author.full_name,author.avatar',
    searchFields: ['reference_no', 'title', 'summary', 'type', 'status', 'priority', 'sp_resolution_no', 'sp_action', 'author.full_name'],
    sort: '-date_filed',
    to: (r) => `/measures/${r.id}`,
    titleOf: (r) => `${r.reference_no} — ${r.title}`,
    metaOf: (r) => [r.type, r.author?.full_name, r.date_filed && `Filed ${fmt(r.date_filed)}`].filter(Boolean).join(' · '),
    snippetOf: (r, q) => searchSnippet(r.summary || r.sp_action || '', q),
    badge: (r) => <StatusBadge code={r.status} />,
  },
  {
    key: 'documents',
    label: 'Documents & PDFs',
    collection: 'lt_documents',
    roles: ALL,
    fields: 'id,title,doc_type,confidentiality,version_no,document_date,physical_location,extracted_text,measure.reference_no,measure.title',
    searchFields: ['title', 'extracted_text', 'doc_type', 'physical_location', 'measure.reference_no', 'measure.title'],
    sort: '-document_date',
    to: (r) => `/documents?open=${r.id}`,
    titleOf: (r) => r.title,
    metaOf: (r) => [String(r.doc_type || '').replace(/_/g, ' '), r.document_date && fmt(r.document_date), r.physical_location].filter(Boolean).join(' · '),
    snippetOf: (r, q) => searchSnippet(r.extracted_text || '', q),
    badge: (r) => <span className={`chip ${r.confidentiality}`}>{r.confidentiality}</span>,
  },
  {
    key: 'sessions',
    label: 'Sessions',
    collection: 'lt_sessions',
    roles: STAFF,
    fields: 'id,session_no,type,date,start_time,venue,status,remarks,presiding_officer.full_name',
    searchFields: ['session_no', 'type', 'venue', 'remarks', 'presiding_officer.full_name'],
    sort: '-date',
    to: (r) => `/sessions/${r.id}`,
    titleOf: (r) => `${String(r.type || 'regular').replace(/_/g, ' ')} Session ${r.session_no}`,
    metaOf: (r) => [fmt(r.date), clock(r.start_time), r.venue].filter(Boolean).join(' · '),
    snippetOf: (r, q) => searchSnippet(r.remarks || '', q),
    badge: (r) => <span className="tag">{String(r.status || '').replace(/_/g, ' ')}</span>,
  },
  {
    key: 'agenda',
    label: 'Agenda Items',
    collection: 'lt_agenda_items',
    roles: STAFF,
    fields: 'id,session,section,ref_no,source,title,remarks,result,measure.reference_no',
    searchFields: ['section', 'ref_no', 'source', 'title', 'remarks', 'measure.reference_no'],
    sort: 'order_no',
    to: (r) => `/sessions/${r.session?.id ?? r.session}`,
    titleOf: (r) => r.ref_no ? `${r.ref_no} — ${r.title || r.section}` : (r.title || String(r.section || '').replace(/_/g, ' ')),
    metaOf: (r) => [String(r.section || '').replace(/_/g, ' '), r.source].filter(Boolean).join(' · '),
    snippetOf: (r, q) => searchSnippet(r.remarks || r.title || '', q),
    badge: (r) => <span className="tag slate">{r.result}</span>,
  },
  {
    key: 'committees',
    label: 'Committees',
    collection: 'lt_committees',
    roles: STAFF,
    fields: 'id,name,description,status,chair.full_name',
    searchFields: ['name', 'description', 'chair.full_name'],
    sort: 'name',
    to: (r) => `/committees/${r.id}`,
    titleOf: (r) => r.name,
    metaOf: (r) => [r.chair?.full_name && `Chair: ${r.chair.full_name}`, r.status].filter(Boolean).join(' · '),
    snippetOf: (r, q) => searchSnippet(r.description || '', q),
  },
  {
    key: 'members',
    label: 'Members',
    collection: 'lt_members',
    roles: INT,
    fields: 'id,full_name,position,sort_order,email,phone,avatar,status',
    searchFields: ['full_name', 'position', 'email', 'phone', 'sort_order'],
    sort: 'sort_order',
    to: (r) => `/members/${r.id}`,
    titleOf: (r) => r.full_name,
    metaOf: (r) => [String(r.position || '').replace(/_/g, ' '), r.email].filter(Boolean).join(' · '),
    avatar: (r) => <MemberAvatar member={r} size="sm" />,
  },
  {
    key: 'barangay',
    label: 'Barangay Review',
    collection: 'lt_barangay_submissions',
    roles: INT,
    fields: 'id,reference_no,title,submission_type,status,date_received,review_due,outcome_remarks,barangay.name',
    searchFields: ['reference_no', 'title', 'submission_type', 'status', 'outcome_remarks', 'barangay.name'],
    sort: '-date_received',
    to: () => '/barangay-review',
    titleOf: (r) => r.reference_no ? `${r.reference_no} — ${r.title}` : r.title,
    metaOf: (r) => [r.submission_type, r.date_received && `Received ${fmt(r.date_received)}`, r.review_due && `Due ${fmt(r.review_due)}`].filter(Boolean).join(' · '),
    snippetOf: (r, q) => searchSnippet(r.outcome_remarks || '', q),
    badge: (r) => <span className="tag">{String(r.status || '').replace(/_/g, ' ')}</span>,
  },
  {
    key: 'movements',
    label: 'Document Movements',
    collection: 'lt_document_movements',
    roles: INT,
    fields: 'id,from_unit,to_unit,date_out,date_received,released_by,received_by,remarks,measure.id,measure.reference_no',
    searchFields: ['from_unit', 'to_unit', 'released_by', 'received_by', 'remarks', 'measure.reference_no'],
    sort: '-date_out',
    to: (r) => (r.measure?.id || r.measure ? `/measures/${r.measure?.id ?? r.measure}` : '/movements'),
    titleOf: (r) => `${r.from_unit} → ${r.to_unit}`,
    metaOf: (r) => [`Out ${fmt(r.date_out)}`, r.date_received ? `Received ${fmt(r.date_received)}` : 'In transit', r.released_by].filter(Boolean).join(' · '),
    snippetOf: (r, q) => searchSnippet(r.remarks || '', q),
  },
];

export default function GlobalSearch() {
  const { role } = useAuth();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState(sp.get('q') || '');
  const [tab, setTab] = useState('all');
  const dq = useDebounced(q, 250);
  const tokens = useMemo(() => tokenizeSearch(dq), [dq]);

  useEffect(() => {
    const paramQ = sp.get('q') || '';
    setQ(paramQ);
  }, [sp]);

  const activeSources = useMemo(() => SOURCES.filter((s) => s.roles.includes(role)), [role]);

  const results = useQueries({
    queries: activeSources.map((src) => ({
      queryKey: ['global-search', src.key, dq],
      enabled: tokens.length > 0,
      queryFn: () => api.items(src.collection, {
        fields: src.fields,
        filter: buildDirectusSearchFilter(dq, src.searchFields),
        sort: src.sort,
        limit: 20,
        meta: 'filter_count',
      }),
    })),
  });

  const sections = useMemo(() => activeSources.map((src, i) => ({
    ...src,
    rows: results[i]?.data?.data ?? [],
    total: results[i]?.data?.meta?.filter_count ?? (results[i]?.data?.data?.length || 0),
    loading: !!results[i]?.isLoading,
    error: results[i]?.error,
  })), [activeSources, results]);

  const totalHits = sections.reduce((sum, s) => sum + s.total, 0);
  const loadingAny = tokens.length > 0 && sections.some((s) => s.loading);
  const firstError = sections.find((s) => s.error)?.error;

  const shownSections = useMemo(() => {
    if (tab === 'all') return sections.filter((s) => s.rows.length > 0);
    return sections.filter((s) => s.key === tab);
  }, [sections, tab]);

  const onSubmit = (e) => {
    e.preventDefault();
    setSp(q.trim() ? { q: q.trim() } : {});
  };

  return (
    <>
      <PageHeading
        eyebrow={['Workspace', 'Advance Search']}
        title="Global full-text search"
        desc="Every keyword you enter must appear somewhere in the record, linked measure, or extracted PDF text to narrow down results."
      />

      <Card>
        <form className="row" style={{ marginTop: 0 }} onSubmit={onSubmit}>
          <label className="top-search" style={{ flex: 1, minWidth: 240, width: 'auto' }}>
            <Search size={16} />
            <input
              type="search"
              autoFocus
              aria-label="Global advance search"
              placeholder='Enter multiple keywords, e.g. plastic 2026 "public market"…'
              value={q}
              onChange={(e) => {
                const v = e.target.value;
                setQ(v);
                setSp(v.trim() ? { q: v } : {}, { replace: true });
              }}
            />
          </label>
          <button className="btn" type="submit">Search</button>
          {q && <button type="button" className="btn ghost" onClick={() => { setQ(''); setSp({}); setTab('all'); }}>Clear</button>}
        </form>

        {tokens.length > 0 && (
          <p className="muted small" style={{ margin: '10px 0 0' }}>
            Matching records containing <strong>all</strong> keywords: {tokens.map((t) => <code key={t} style={{ marginRight: 6 }}>{t}</code>)}
            {!loadingAny && ` · ${totalHits} total match${totalHits === 1 ? '' : 'es'}`}
          </p>
        )}
      </Card>

      {tokens.length > 0 && (
        <div className="search-tabs" role="tablist" aria-label="Filter results by module">
          <button type="button" role="tab" aria-selected={tab === 'all'} className={`btn sm ${tab === 'all' ? '' : 'ghost'}`} onClick={() => setTab('all')}>
            All ({totalHits})
          </button>
          {sections.map((s) => (
            <button
              key={s.key}
              type="button"
              role="tab"
              aria-selected={tab === s.key}
              className={`btn sm ${tab === s.key ? '' : 'ghost'}`}
              onClick={() => setTab(s.key)}
            >
              {s.label} ({s.total})
            </button>
          ))}
        </div>
      )}

      <ErrorMsg error={firstError} />

      {!tokens.length ? (
        <Card title="Tips for narrowing your search">
          <ul className="list">
            <li><span><strong>Combine words (AND logic)</strong> — Typing <code>plastic penalty 2026</code> returns only records containing all three words across any indexed field.</span></li>
            <li><span><strong>Exact phrases</strong> — Wrap phrases in quotes, e.g. <code>"Sangguniang Panlalawigan"</code> or <code>"Committee on Environment"</code>.</span></li>
            <li><span><strong>PDF full-text search</strong> — Searches inside extracted text of uploaded ordinances, resolutions, committee reports, and minutes.</span></li>
          </ul>
        </Card>
      ) : loadingAny && !shownSections.length ? (
        <Loading />
      ) : !shownSections.length ? (
        <Card><p className="muted pad">No records matched all keywords ({tokens.join(', ')}). Try fewer or broader keywords.</p></Card>
      ) : (
        shownSections.map((s) => (
          <Card
            key={s.key}
            title={`${s.label} (${s.total})`}
            subtitle={s.total > s.rows.length ? `Showing top ${s.rows.length} of ${s.total} matches — add more keywords to narrow down.` : undefined}
          >
            {s.rows.map((r) => {
              const snippet = s.snippetOf?.(r, dq);
              return (
                <div key={r.id} className="search-hit">
                  <div className="search-hit-top">
                    {s.avatar?.(r)}
                    <Link to={s.to(r)} style={{ fontWeight: 650 }}>{s.titleOf(r)}</Link>
                    {s.badge?.(r)}
                  </div>
                  <div className="muted small">{s.metaOf(r)}</div>
                  {snippet && <p>{snippet}</p>}
                </div>
              );
            })}
          </Card>
        ))
      )}
    </>
  );
}
