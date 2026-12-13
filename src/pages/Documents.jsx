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
import { buildDirectusSearchFilter } from '../lib/search';
import { isStaff } from '../lib/workflow';
import CrudPage from './CrudPage';

const TYPES = DOC.fields.find((f) => f.key === 'doc_type').options;
const nice = (s) => String(s || '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const blank = { title: '', doc_type: 'committee_report', confidentiality: 'internal', document_date: '', author: '', measure: '', session: '', committee: '', physical_location: '', file: null };

// Direct upload (committee reports, minutes, agendas…). Stored in lt_documents as internal; measure attachments are forced public.
function Upload({ open, onClose }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [v, setV] = useState(blank);
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const up = useMutation({
    mutationFn: async () => {
      const b = {
        title: v.title,
        doc_type: v.doc_type,
        confidentiality: v.measure ? 'public' : v.confidentiality,
        status: 'final',
        document_date: v.document_date || null,
        measure: v.measure || null,
        author: v.author || null,
        session: v.session || null,
        committee: v.committee || null,
        physical_location: v.physical_location || null,
      };
      Object.assign(b, await DOC.onFile(v.file));
      b.file = (await api.upload(v.file)).data.id;
      const saved = await api.create('lt_documents', await DOC.beforeSave(b, null, user));
      await DOC.afterSave?.(saved?.data ?? b, { id: null, body: b, old: null, user });
      return saved;
    },
    onSuccess: () => {
      ['documents', 'crud', 'history', 'measure'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      setV(blank);
      onClose();
    },
  });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Upload document"
      subtitle="Committee reports, minutes, SP review resolutions, or other official records."
    >
      <form className="form-grid" onSubmit={(e) => { e.preventDefault(); up.mutate(); }}>
        <label className="span2">
          Document title *
          <input required placeholder="e.g. Committee Report No. 196 — Waste Management" value={v.title} onChange={set('title')} />
        </label>
        <label>
          Type *
          <select value={v.doc_type} onChange={set('doc_type')}>
            {TYPES.map((t) => <option key={t} value={t}>{nice(t)}</option>)}
          </select>
        </label>
        <label>
          Access level
          <select value={v.measure ? 'public' : v.confidentiality} disabled={!!v.measure} onChange={set('confidentiality')}>
            {v.measure && <option value="public">Public (measure attachment)</option>}
            <option value="internal">Internal</option>
            <option value="restricted">Restricted</option>
          </select>
        </label>
        <label className="span2">
          Linked measure (optional)
          <RelSelect collection="lt_measures" labelField="reference_no" sub="title" value={v.measure} onChange={(x) => setV({ ...v, measure: x })} />
          <span className="field-hint">Link a measure so committee reports or signed copies unlock workflow steps and appear on the measure timeline.</span>
        </label>
        <label>
          Session (optional)
          <RelSelect collection="lt_sessions" labelField="session_no" sub="venue" value={v.session} onChange={(x) => setV({ ...v, session: x })} />
        </label>
        <label>
          Committee (optional)
          <RelSelect collection="lt_committees" labelField="name" value={v.committee} onChange={(x) => setV({ ...v, committee: x })} />
        </label>
        <label>
          Author (optional)
          <RelSelect collection="lt_members" labelField="full_name" value={v.author} onChange={(x) => setV({ ...v, author: x })} />
          <span className="field-hint">Use for archived measures that are not tracked in this system.</span>
        </label>
        <label>
          Document date
          <input type="date" value={v.document_date} onChange={set('document_date')} />
        </label>
        <label className="span2">
          Physical location (optional)
          <input placeholder="e.g. Cabinet B · Binder 3" value={v.physical_location} onChange={set('physical_location')} />
        </label>
        <label className="span2">
          PDF file *
          <input type="file" accept="application/pdf" required onChange={(e) => setV({ ...v, file: e.target.files[0] })} />
          <span className="field-hint">{v.file ? `Selected: ${v.file.name}` : 'PDF text is extracted automatically for search.'}</span>
        </label>
        <ErrorMsg error={up.error} />
        <div className="dlg-foot">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={up.isPending}>{up.isPending ? 'Uploading…' : 'Upload document'}</button>
        </div>
      </form>
    </Dialog>
  );
}

const Row = memo(function Row({ d, onOpen }) {
  return (
    <button className="doc-row" onClick={() => onOpen(d.id)}>
      <span className="file-ic">PDF</span>
      <span className="doc-main">
        <strong>{d.title}</strong>
        <span>{nice(d.doc_type)} · {fmt(d.document_date)}{d.physical_location ? ` · ${d.physical_location}` : ''}</span>
      </span>
      <span className="doc-tags">
        <span className={`chip ${d.confidentiality}`}>{d.confidentiality}</span>
        <span className="chip ver">v{d.version_no || 1}</span>
      </span>
    </button>
  );
});

export default function Documents() {
  const { role } = useAuth();
  const staff = isStaff(role);
  const internal = role !== 'visitor';
  const [sp] = useSearchParams();
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 300);
  const [type, setType] = useState('');
  const [access, setAccess] = useState('');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(25);
  const [openId, setOpenId] = useState(sp.get('open'));
  const [docTab, setDocTab] = useState('preview');
  const [ver, setVer] = useState(null);
  const [up, setUp] = useState(false);

  const baseFilter = useMemo(() => ({ ...(type && { doc_type: { _eq: type } }), ...(access && { confidentiality: { _eq: access } }) }), [type, access]);
  const filter = useMemo(() => buildDirectusSearchFilter(dq, DOC.searchFields, baseFilter), [dq, baseFilter]);
  const list = useQuery({
    queryKey: ['documents', 'page', filter ?? null, page, size],
    placeholderData: keepPreviousData,
    queryFn: () => api.items('lt_documents', { fields: 'id,title,doc_type,confidentiality,status,version_no,document_date,file,measure,author.full_name,session,committee,physical_location', filter, sort: '-document_date', limit: size, page, meta: 'filter_count' }),
    select: (r) => ({ rows: r.data, total: r.meta?.filter_count ?? r.data.length }),
  });
  const data = list.data?.rows ?? [];
  const total = list.data?.total ?? 0;
  const isLoading = list.isLoading;
  const isFetching = list.isFetching;
  const one = useQuery({ queryKey: ['doc-one', openId], enabled: !!openId && !data.some((d) => d.id === openId), queryFn: () => api.item('lt_documents', openId), select: (r) => r.data });
  const doc = data.find((d) => d.id === openId) || one.data;
  const versions = useQuery({ queryKey: ['versions', doc?.id], enabled: !!doc, queryFn: () => api.items('lt_document_versions', { filter: { document: { _eq: doc.id } }, sort: '-version_no' }), select: (r) => r.data });
  const mv = useMemo(() => (doc ? { key: 'document', id: doc.id, defaults: doc.measure ? { measure: doc.measure } : undefined } : null), [doc?.id, doc?.measure]);
  const stats = useMemo(() => ({ pub: data.filter((d) => d.confidentiality === 'public').length, internal: data.filter((d) => d.confidentiality !== 'public').length, rev: data.filter((d) => (d.version_no || 1) > 1).length }), [data]);
  const close = () => { setOpenId(null); setVer(null); setDocTab('preview'); };

  return (
    <>
      <PageHeading eyebrow={['Workspace', 'Documents']} title="Document library" desc="Search titles and the text inside PDFs. Every file is stored once and linked to its measure, session or committee.">
        {staff && <button className="btn" onClick={() => setUp(true)}><Plus size={16} /> Upload</button>}
      </PageHeading>
      <div className="doc-summary">
        <div><strong>{total}</strong><span>Documents match</span></div>
        <div><strong>{stats.pub}</strong><span>Public (this page)</span></div>
        <div><strong>{stats.internal}</strong><span>Internal / restricted</span></div>
        <div><strong>{stats.rev}</strong><span>With revisions</span></div>
      </div>
      <div className="filter-bar">
        <div className="row">
          <label className="top-search" style={{ flex: 1, minWidth: 220, width: 'auto' }}>
            <Search size={15} />
            <input type="search" aria-label="Search documents" placeholder="Advance search across titles & PDF text…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          </label>
          <select aria-label="Type" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
            <option value="">All types</option>
            {TYPES.map((t) => <option key={t} value={t}>{nice(t)}</option>)}
          </select>
          <select aria-label="Access" value={access} onChange={(e) => { setAccess(e.target.value); setPage(1); }}>
            <option value="">Any access</option>
            <option value="public">Public</option>
            <option value="internal">Internal</option>
            <option value="restricted">Restricted</option>
          </select>
        </div>
      </div>
      {isLoading ? <Loading /> : (
        <div className="doc-list" aria-live="polite" aria-busy={isFetching}>
          {data.map((d) => <Row key={d.id} d={d} onOpen={(id) => { setOpenId(id); setDocTab('preview'); setVer(null); }} />)}
          {!data.length && <p className="muted pad">No documents found.</p>}
        </div>
      )}
      <Pagination page={page} size={size} total={total} onPage={setPage} onSize={(n) => { setSize(n); setPage(1); }} />

      <Dialog
        wide
        open={!!doc}
        onClose={close}
        title={doc?.title || 'Document'}
        subtitle={doc ? `${nice(doc.doc_type)} · ${fmt(doc.document_date)}${doc.physical_location ? ` · ${doc.physical_location}` : ''}` : ''}
      >
        {doc && (
          <>
            <div className="row" style={{ marginTop: 0 }}>
              <span className={`chip ${doc.confidentiality}`}>{doc.confidentiality}</span>
              <span className="chip ver">v{doc.version_no || 1}</span>
              {ver && <span className="tag">Viewing archived file</span>}
            </div>
            <div className="tabs" role="tablist" style={{ marginTop: 10 }}>
              <button type="button" role="tab" aria-selected={docTab === 'preview'} className={docTab === 'preview' ? 'active' : ''} onClick={() => setDocTab('preview')}>PDF Preview</button>
              <button type="button" role="tab" aria-selected={docTab === 'versions'} className={docTab === 'versions' ? 'active' : ''} onClick={() => setDocTab('versions')}>
                Versions <em>{(versions.data?.length || 0) + 1}</em>
              </button>
              {internal && <button type="button" role="tab" aria-selected={docTab === 'movements'} className={docTab === 'movements' ? 'active' : ''} onClick={() => setDocTab('movements')}>Movement log</button>}
            </div>

            {docTab === 'preview' && <PdfViewer key={ver ?? doc.file} fileId={ver ?? doc.file} title={doc.title} search={dq} />}
            {docTab === 'versions' && (
              <ul className="list">
                <li>
                  <span><strong>Current version (v{doc.version_no || 1})</strong></span>
                  <button type="button" className="btn ghost sm" onClick={() => { setVer(null); setDocTab('preview'); }}>View in preview</button>
                </li>
                {(versions.data || []).map((x) => (
                  <li key={x.id}>
                    <span>v{x.version_no} <small className="muted">uploaded {fmt(x.uploaded_at)}</small></span>
                    <button type="button" className="btn ghost sm" onClick={() => { setVer(x.file); setDocTab('preview'); }}>View in preview</button>
                  </li>
                ))}
              </ul>
            )}
            {docTab === 'movements' && internal && mv && <CrudPage cfg={PARTS.movements} parent={mv} />}
            <div className="dlg-foot"><button type="button" className="btn ghost" onClick={close}>Close</button></div>
          </>
        )}
      </Dialog>
      {staff && <Upload open={up} onClose={() => setUp(false)} />}
    </>
  );
}
