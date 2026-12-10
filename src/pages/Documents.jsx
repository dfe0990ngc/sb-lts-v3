import { memo, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Dialog, ErrorMsg, Loading, PageHeading, fmt } from '../components/ui';
import PdfViewer from '../components/PdfViewer';
import Pagination from '../components/Pagination';
import RelSelect from '../components/RelSelect';
import { useDebounced } from '../lib/hooks';
import { DOC, PARTS } from '../lib/resources';
import { isStaff } from '../lib/workflow';
import CrudPage from './CrudPage';

const TYPES = DOC.fields.find((f) => f.key === 'doc_type').options;
const nice = (s) => String(s || '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const blank = { title: '', doc_type: 'committee_report', confidentiality: 'internal', document_date: '', session: '', committee: '', file: null };

// Direct upload (committee reports, minutes, agendas…). Stored in lt_documents as internal; only measure attachments are public.
function Upload({ open, onClose }) {
  const { user } = useAuth(); const qc = useQueryClient(); const [v, setV] = useState(blank);
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const up = useMutation({ mutationFn: async () => {
    const b = { title: v.title, doc_type: v.doc_type, confidentiality: v.confidentiality, status: 'final', document_date: v.document_date || null, session: v.session || null, committee: v.committee || null };
    Object.assign(b, await DOC.onFile(v.file)); b.file = (await api.upload(v.file)).data.id;
    return api.create('lt_documents', await DOC.beforeSave(b, null, user));
  }, onSuccess: () => { ['documents', 'crud'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); setV(blank); onClose(); } });
  return (
    <Dialog open={open} onClose={onClose} title="Upload document">
      <form className="form" onSubmit={(e) => { e.preventDefault(); up.mutate(); }}>
        <label>Title *<input required value={v.title} onChange={set('title')} /></label>
        <label>Type *<select value={v.doc_type} onChange={set('doc_type')}>{TYPES.map((t) => <option key={t} value={t}>{nice(t)}</option>)}</select></label>
        <label>Access<select value={v.confidentiality} onChange={set('confidentiality')}><option value="internal">Internal</option><option value="restricted">Restricted</option></select></label>
        <label>Session (optional)<RelSelect collection="lt_sessions" labelField="session_no" sub="venue" value={v.session} onChange={(x) => setV({ ...v, session: x })} /></label>
        <label>Committee (optional)<RelSelect collection="lt_committees" labelField="name" value={v.committee} onChange={(x) => setV({ ...v, committee: x })} /></label>
        <label>Document date<input type="date" value={v.document_date} onChange={set('document_date')} /></label>
        <label>PDF file *<input type="file" accept="application/pdf" required onChange={(e) => setV({ ...v, file: e.target.files[0] })} /></label>
        <ErrorMsg error={up.error} />
        <div className="row end"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={up.isPending}>{up.isPending ? 'Uploading…' : 'Upload'}</button></div>
      </form>
    </Dialog>
  );
}

const Row = memo(function Row({ d, onOpen }) {
  return (
    <button className="doc-row" onClick={() => onOpen(d.id)}>
      <span className="file-ic">PDF</span>
      <span className="doc-main"><strong>{d.title}</strong><span>{nice(d.doc_type)} · {fmt(d.document_date)}{d.physical_location ? ` · ${d.physical_location}` : ''}</span></span>
      <span className="doc-tags"><span className={`chip ${d.confidentiality}`}>{d.confidentiality}</span><span className="chip ver">v{d.version_no || 1}</span></span>
    </button>
  );
});

export default function Documents() {
  const { role } = useAuth(); const staff = isStaff(role); const [sp] = useSearchParams();
  const [q, setQ] = useState(''); const dq = useDebounced(q, 300); const [type, setType] = useState(''); const [access, setAccess] = useState(''); const [page, setPage] = useState(1); const [size, setSize] = useState(25);
  const [openId, setOpenId] = useState(sp.get('open')); const [ver, setVer] = useState(null); const [up, setUp] = useState(false);
  const filter = useMemo(() => ({ ...(type && { doc_type: { _eq: type } }), ...(access && { confidentiality: { _eq: access } }) }), [type, access]);
  const list = useQuery({ queryKey: ['documents', 'page', dq, filter, page, size], placeholderData: keepPreviousData,
    queryFn: () => api.items('lt_documents', { fields: 'id,title,doc_type,confidentiality,status,version_no,document_date,file,measure,session,committee,physical_location', filter, search: dq || undefined, sort: '-document_date', limit: size, page, meta: 'filter_count' }), select: (r) => ({ rows: r.data, total: r.meta?.filter_count ?? r.data.length }) });
  const data = list.data?.rows ?? []; const total = list.data?.total ?? 0; const isLoading = list.isLoading; const isFetching = list.isFetching;
  const one = useQuery({ queryKey: ['doc-one', openId], enabled: !!openId && !data.some((d) => d.id === openId), queryFn: () => api.item('lt_documents', openId), select: (r) => r.data });
  const doc = data.find((d) => d.id === openId) || one.data;
  const versions = useQuery({ queryKey: ['versions', doc?.id], enabled: !!doc, queryFn: () => api.items('lt_document_versions', { filter: { document: { _eq: doc.id } }, sort: '-version_no' }), select: (r) => r.data });
  const mv = useMemo(() => (doc ? { key: 'document', id: doc.id } : null), [doc?.id]);
  const stats = useMemo(() => ({ pub: data.filter((d) => d.confidentiality === 'public').length, internal: data.filter((d) => d.confidentiality !== 'public').length, rev: data.filter((d) => (d.version_no || 1) > 1).length }), [data]);
  const close = () => { setOpenId(null); setVer(null); };
  return (
    <>
      <PageHeading eyebrow={['Workspace', 'Documents']} title="Document library" desc="Search titles and the text inside PDFs. Every file is stored once and linked to its measure, session or committee.">
        {staff && <button className="btn" onClick={() => setUp(true)}><Plus size={16} /> Upload</button>}</PageHeading>
      <div className="doc-summary"><div><strong>{total}</strong><span>Documents match</span></div><div><strong>{stats.pub}</strong><span>Public (this page)</span></div><div><strong>{stats.internal}</strong><span>Internal / restricted</span></div><div><strong>{stats.rev}</strong><span>With revisions</span></div></div>
      <div className="filter-bar"><div className="row">
        <label className="top-search" style={{ flex: 1, minWidth: 220, width: 'auto' }}><Search size={15} /><input type="search" aria-label="Search documents" placeholder="Search titles and document text…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></label>
        <select aria-label="Type" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}><option value="">All types</option>{TYPES.map((t) => <option key={t} value={t}>{nice(t)}</option>)}</select>
        <select aria-label="Access" value={access} onChange={(e) => { setAccess(e.target.value); setPage(1); }}><option value="">Any access</option><option value="public">Public</option><option value="internal">Internal</option><option value="restricted">Restricted</option></select></div></div>
      {isLoading ? <Loading /> : <div className="doc-list" aria-live="polite" aria-busy={isFetching}>{data.map((d) => <Row key={d.id} d={d} onOpen={setOpenId} />)}{!data.length && <p className="muted pad">No documents found.</p>}</div>}
      <Pagination page={page} size={size} total={total} onPage={setPage} onSize={(n) => { setSize(n); setPage(1); }} />
      <Dialog wide open={!!doc} onClose={close} title={doc?.title || 'Document'}>
        {doc && <>
          <div className="row"><span className={`chip ${doc.confidentiality}`}>{doc.confidentiality}</span><span className="chip ver">v{doc.version_no || 1}</span><span className="muted small">{nice(doc.doc_type)} · {fmt(doc.document_date)}</span></div>
          <PdfViewer key={ver ?? doc.file} fileId={ver ?? doc.file} title={doc.title} search={dq} />
          <h3>Versions</h3>
          <ul className="list"><li><span>Current (v{doc.version_no || 1})</span><button className="link" onClick={() => setVer(null)}>View</button></li>
            {(versions.data || []).map((x) => <li key={x.id}><span>v{x.version_no} <small className="muted">{fmt(x.uploaded_at)}</small></span><button className="link" onClick={() => setVer(x.file)}>View</button></li>)}</ul>
          {staff && mv && <CrudPage cfg={PARTS.movements} parent={mv} />}
          <div className="row end"><button className="btn ghost" onClick={close}>Close</button></div>
        </>}
      </Dialog>
      {staff && <Upload open={up} onClose={() => setUp(false)} />}
    </>
  );
}
