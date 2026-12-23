import { memo, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, FolderOpen, Tag, List, ChevronDown, ChevronRight, Calendar, User, ExternalLink, FileText } from 'lucide-react';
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
const blank = { title: '', doc_type: 'committee_report', confidentiality: 'internal', document_date: '', author: '', measure: '', session: '', committee: '', physical_location: '', tags: '', file: null };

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
        tags: v.tags || null,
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
        <label>
          Physical location (optional)
          <input placeholder="e.g. Cabinet B · Binder 3" value={v.physical_location} onChange={set('physical_location')} />
        </label>
        <label>
          Tags (optional)
          <input placeholder="budget, zoning, report" value={v.tags} onChange={set('tags')} />
          <span className="field-hint">Comma-separated tags for grouping and filtering documents.</span>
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
  const dateStr = d.document_date ? new Date(d.document_date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : 'No date';
  const year = d.document_date ? new Date(d.document_date).getFullYear() : null;
  const month = d.document_date ? new Date(d.document_date).toLocaleString('default', { month: 'long' }) : null;
  const folderPath = year && month ? `${year} / ${month}` : (year ? `${year}` : '');
  const tagChips = d.tags ? d.tags.split(',').map(t => t.trim()).filter(Boolean).slice(0, 3) : [];

  return (
    <div className="doc-card" onClick={() => onOpen(d.id)}>
      <div className="doc-card-left">
        <div className="doc-card-icon">
          <FileText size={20} />
        </div>
        <div className="doc-card-content">
          <div className="doc-card-meta">
            <span className="chip ordinance">{nice(d.doc_type)}</span>
            <span className="doc-card-date"><Calendar size={13} /> {dateStr}</span>
            {folderPath && <span className="doc-card-folder"><FolderOpen size={13} /> {folderPath}</span>}
            <span className={`chip ${d.confidentiality}`}>{d.confidentiality}</span>
          </div>
          <h3 className="doc-card-title">{d.title}</h3>
          <div className="doc-card-footer-info">
            {d.author?.full_name && (
              <span className="doc-card-author">
                <User size={13} /> {d.author.full_name}
              </span>
            )}
            {tagChips.length > 0 && (
              <span className="doc-tag-chips">
                {tagChips.map(t => <span key={t} className="chip tag">{t}</span>)}
                {d.tags.split(',').length > 3 && <span className="chip more">+{d.tags.split(',').length - 3}</span>}
              </span>
            )}
          </div>
        </div>
      </div>
      <div className="doc-card-right">
        <button className="btn sm primary-action" onClick={(e) => { e.stopPropagation(); onOpen(d.id); }}>
          Open <ExternalLink size={14} />
        </button>
      </div>
    </div>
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
  const [sortBy, setSortBy] = useState('-document_date');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(25);
  const [openId, setOpenId] = useState(sp.get('open'));
  const [docTab, setDocTab] = useState('preview');
  const [ver, setVer] = useState(null);
  const [up, setUp] = useState(false);
  const [folderYear, setFolderYear] = useState(null);
  const [folderMonth, setFolderMonth] = useState(null);
  const [expandedYears, setExpandedYears] = useState(new Set([new Date().getFullYear()]));

  const toggleExpandYear = (e, y) => {
    e.stopPropagation();
    setExpandedYears(prev => {
      const next = new Set(prev);
      if (next.has(y)) next.delete(y);
      else next.add(y);
      return next;
    });
  };

  const baseFilter = useMemo(() => ({
    ...(type && { doc_type: { _eq: type } }),
    ...(access && { confidentiality: { _eq: access } }),
    ...(folderYear && {
      document_date: {
        _between: folderMonth
          ? [`${folderYear}-${String(folderMonth).padStart(2, '0')}-01`, `${folderYear}-${String(folderMonth).padStart(2, '0')}-28`]
          : [`${folderYear}-01-01`, `${folderYear}-12-31`]
      }
    })
  }), [type, access, folderYear, folderMonth]);

  const filter = useMemo(() => buildDirectusSearchFilter(dq, DOC.searchFields, baseFilter), [dq, baseFilter]);

  const list = useQuery({
    queryKey: ['documents', 'page', filter ?? null, page, size, sortBy],
    placeholderData: keepPreviousData,
    queryFn: () => api.items('lt_documents', { fields: 'id,title,doc_type,confidentiality,status,version_no,document_date,file,measure,author.full_name,session,committee,physical_location,tags', filter, sort: sortBy, limit: size, page, meta: 'filter_count' }),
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

  // Extract years from loaded data or default recent years
  const years = useMemo(() => {
    const ys = new Set([2026, 2025, 2024, 2023, 2022]);
    data.forEach((d) => {
      if (d.document_date) {
        const y = new Date(d.document_date).getFullYear();
        if (!isNaN(y)) ys.add(y);
      }
    });
    return Array.from(ys).sort((a, b) => b - a);
  }, [data]);

  const monthName = (m) => new Date(2000, m - 1).toLocaleString('default', { month: 'long' });

  const close = () => { setOpenId(null); setVer(null); setDocTab('preview'); };

  const currentFolderPath = folderYear
    ? (folderMonth ? `${folderYear} / ${monthName(folderMonth)}` : `${folderYear}`)
    : 'All folders';

  return (
    <>
      <div className="documents-layout-wrapper">
        {/* Left Sidebar: Folders */}
        <aside className="documents-sidebar" aria-label="Folders sidebar">
          <div className="sidebar-header">
            <span className="sidebar-title">FOLDERS</span>
          </div>
          <div className="sidebar-nav">
            <button
              className={`sidebar-item ${!folderYear && !folderMonth ? 'active' : ''}`}
              onClick={() => { setFolderYear(null); setFolderMonth(null); setPage(1); }}
            >
              <span className="sidebar-label"><FolderOpen size={16} /> All folders</span>
              <span className="sidebar-badge">{total}</span>
            </button>

            {years.map((y) => {
              const isExpanded = expandedYears.has(y);
              return (
                <div key={y} className="sidebar-folder-group">
                  <div
                    className={`sidebar-item ${folderYear === y && folderMonth === null ? 'active' : ''}`}
                    onClick={() => {
                      setFolderYear(y);
                      setFolderMonth(null);
                      setPage(1);
                    }}
                  >
                    <span className="sidebar-label">
                      <FolderOpen size={16} /> {y}
                    </span>
                    <button className="expand-btn" onClick={(e) => toggleExpandYear(e, y)}>
                      {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="sidebar-subfolders">
                      {[12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((m) => {
                        const mName = monthName(m);
                        return (
                          <button
                            key={m}
                            className={`sidebar-subitem ${folderYear === y && folderMonth === m ? 'active' : ''}`}
                            onClick={() => { setFolderYear(y); setFolderMonth(m); setPage(1); }}
                          >
                            <span className="sidebar-label">{mName}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>

        {/* Right Main Content */}
        <main className="documents-main">
          <PageHeading eyebrow={['Workspace', 'Documents']} title="Document library" desc="Search titles and the text inside PDFs. Every file is stored once and linked to its measure, session or committee.">
            {staff && <button className="btn" onClick={() => setUp(true)}><Plus size={16} /> Upload</button>}
          </PageHeading>

          {/* Top Search & Filter Bar */}
          <div className="doc-top-bar">
            <div className="doc-search-box">
              <Search size={18} />
              <input
                type="search"
                aria-label="Search documents"
                placeholder="Search title, author or content..."
                value={q}
                onChange={(e) => { setQ(e.target.value); setPage(1); }}
              />
              <span className="search-shortcut-badge">/</span>
            </div>
            <div className="doc-sort-box">
              <select aria-label="Sort by" value={sortBy} onChange={(e) => { setSortBy(e.target.value); setPage(1); }}>
                <option value="-document_date">Newest first (default)</option>
                <option value="document_date">Oldest first</option>
                <option value="title">Title (A-Z)</option>
                <option value="-version_no">Version</option>
              </select>
            </div>
          </div>

          {/* Type Pills */}
          <div className="doc-type-pills">
            <button
              className={`type-pill ${type === '' ? 'active' : ''}`}
              onClick={() => { setType(''); setPage(1); }}
            >
              All types
            </button>
            {TYPES.map((t) => (
              <button
                key={t}
                className={`type-pill ${type === t ? 'active' : ''}`}
                onClick={() => { setType(t); setPage(1); }}
              >
                {nice(t)}
              </button>
            ))}
          </div>

          {/* Results Info & Breadcrumb */}
          <div className="doc-results-header">
            <div className="doc-count-info">
              <strong>{total.toLocaleString()}</strong> records · page {page} of {Math.max(1, Math.ceil(total / size))}
            </div>
            <div className="doc-breadcrumb">
              <FolderOpen size={14} /> {currentFolderPath}
            </div>
          </div>

          {/* Document Cards List */}
          {isLoading ? <Loading /> : (
            <div className="doc-cards-list" aria-live="polite" aria-busy={isFetching}>
              {data.map((d) => <Row key={d.id} d={d} onOpen={(id) => { setOpenId(id); setDocTab('preview'); setVer(null); }} />)}
              {!data.length && <p className="muted pad">No documents found matching your criteria.</p>}
            </div>
          )}

          <Pagination page={page} size={size} total={total} onPage={setPage} onSize={(n) => { setSize(n); setPage(1); }} />
        </main>
      </div>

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
              {doc.tags && (
                <span className="doc-tag-chips">
                  {doc.tags.split(',').map(t => t.trim()).filter(Boolean).map(t => (
                    <span key={t} className="chip tag">{t}</span>
                  ))}
                </span>
              )}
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
