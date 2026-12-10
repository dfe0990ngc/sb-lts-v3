import { memo, useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { LayoutGrid, Plus, Rows3, Search } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Card, Dialog, ErrorMsg, Loading, PageHeading, fmt } from '../components/ui';
import PdfViewer from '../components/PdfViewer';
import Pagination from '../components/Pagination';
import RelSelect from '../components/RelSelect';
import { useDebounced } from '../lib/hooks';

const nice = (s) => String(s).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const norm = (f, v) => (v == null ? '' : f.type === 'date' ? String(v).slice(0, 10) : f.type === 'datetime-local' ? String(v).slice(0, 16) : f.type === 'rel' ? v.id ?? v : v);
const rid = (x) => x?.id ?? x;

const Field = memo(function Field({ f, value, onChange, options }) {
  const id = `f-${f.key}`; const c = { id, required: f.required, value: value ?? '', onChange: (e) => onChange(f.key, e.target.value) };
  if (f.type === 'checkbox') return <label className="check"><input type="checkbox" checked={!!value} onChange={(e) => onChange(f.key, e.target.checked)} /> {f.label}</label>;
  if (f.type === 'rel') return <label htmlFor={id}>{f.label}{f.required && ' *'}<RelSelect id={id} collection={f.rel.collection} labelField={f.rel.label} sub={f.rel.sub} value={value} required={f.required} onChange={(v) => onChange(f.key, v)} /></label>;
  const input = f.type === 'textarea' ? <textarea rows={3} {...c} />
    : f.type === 'select' ? <select {...c}><option value="">—</option>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
    : f.type === 'file' ? <input id={id} type="file" accept="application/pdf" required={f.required} onChange={(e) => onChange(f.key, e.target.files[0])} />
    : <input type={f.type || 'text'} {...c} />;
  return <label htmlFor={id}>{f.label}{f.required && ' *'}{input}</label>;
});

function RecordForm({ fields, options, row, defaults, save, onClose }) {
  const shown = fields.filter((f) => f.form !== false);
  const [v, setV] = useState(() => Object.fromEntries(shown.map((f) => [f.key, row ? norm(f, row[f.key]) : f.default ?? ''])));
  const onChange = useCallback((k, val) => setV((s) => ({ ...s, [k]: val })), []);
  const submit = (e) => {
    e.preventDefault(); const body = {};
    shown.forEach((f) => { let x = v[f.key]; if (x === '' || x === undefined) x = f.type === 'checkbox' ? false : null; if (f.type === 'number' && x !== null) x = Number(x); if (f.type === 'file' && !(x instanceof File)) return; body[f.key] = x; });
    save.mutate({ id: row?.id, old: row, body: row ? body : { ...body, ...defaults } });
  };
  return (
    <form className="form" onSubmit={submit}>
      {shown.map((f) => <Field key={f.key} f={f} value={v[f.key]} onChange={onChange} options={options[f.key]} />)}
      <ErrorMsg error={save.error} />
      <div className="row end"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</button></div>
    </form>
  );
}

// parent = { key, id, hide?, defaults?, canEdit? } embeds the table in a detail page, filtered to and linked with that parent.
export default function CrudPage({ cfg, parent }) {
  const { user, role } = useAuth(); const qc = useQueryClient();
  const can = (a) => !cfg.readOnly && !!cfg.roles[a]?.includes(role);
  const ov = parent && 'canEdit' in parent ? !!parent.canEdit && !cfg.readOnly : null;
  const [canC, canU, canD] = ov !== null ? [ov, ov, ov] : [can('create'), can('update'), can('delete')];
  const fields = useMemo(() => cfg.fields.filter((f) => f.key !== parent?.key && !parent?.hide?.includes(f.key)), [cfg, parent]);
  const scope = useMemo(() => { const s = { ...cfg.scope?.(user, role), ...(parent && { [parent.key]: { _eq: parent.id } }) }; return Object.keys(s).length ? s : undefined; }, [cfg, user, role, parent]);
  const defaults = useMemo(() => ({ ...cfg.defaults?.(user), ...(parent && { [parent.key]: parent.id, ...parent.defaults }) }), [cfg, user, parent]);
  const [search, setSearch] = useState(''); const dq = useDebounced(search, 300); // server-side, debounced
  const [mode, setMode] = useState(cfg.card && !parent ? 'cards' : 'table'); const [page, setPage] = useState(1); const [size, setSize] = useState(parent ? 10 : cfg.card ? 12 : 25); const [sorting, setSorting] = useState([]);
  const sort = sorting[0] ? `${sorting[0].desc ? '-' : ''}${sorting[0].id}` : cfg.sort;
  const rows = useQuery({ queryKey: ['crud', cfg.collection, scope ?? null, dq, page, size, sort ?? null], placeholderData: keepPreviousData,
    queryFn: () => api.items(cfg.collection, { filter: scope, sort, search: dq || undefined, limit: size, page, meta: 'filter_count' }), select: (r) => ({ list: cfg.transform ? cfg.transform(r.data) : r.data, total: r.meta?.filter_count ?? r.data.length }) });
  const list = rows.data?.list ?? []; const total = rows.data?.total ?? 0;
  const stats = useQuery({ queryKey: ['crud-enrich', cfg.collection, list.map((r) => r.id).join(',')], enabled: !!cfg.enrich && mode === 'cards' && list.length > 0, staleTime: 60_000, queryFn: () => cfg.enrich(list) });
  const relFields = useMemo(() => fields.filter((f) => f.type === 'rel'), [fields]);
  // Labels for the ids on screen only (never loads a whole related collection).
  const labels = useQueries({ queries: relFields.map((f) => { const ids = [...new Set(list.map((r) => rid(r[f.key])).filter(Boolean))].sort();
    return { queryKey: ['rel-labels', f.rel.collection, f.rel.label, ids.join(',')], enabled: ids.length > 0, staleTime: 60_000, queryFn: () => api.items(f.rel.collection, { filter: { id: { _in: ids } }, fields: `id,${f.rel.label}`, limit: -1 }), select: (r) => new Map(r.data.map((x) => [x.id, x[f.rel.label]])) }; }), combine: (rs) => rs.map((r) => r.data) });
  const options = useMemo(() => Object.fromEntries(fields.filter((f) => f.type === 'select').map((f) => [f.key, f.options.map((o) => ({ value: o, label: nice(o) }))])), [fields]);
  const [form, setForm] = useState(null); const [del, setDel] = useState(null); const [view, setView] = useState(null);
  const done = () => { ['crud', 'crud-enrich', 'insight', 'documents', 'measures', 'rel-all', 'rel-count', 'rel-search', 'rel-labels'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); setForm(null); setDel(null); };
  const save = useMutation({ onSuccess: done, mutationFn: async ({ id, body, old }) => {
    let b = { ...body };
    for (const f of cfg.fields) if (f.type === 'file' && b[f.key] instanceof File) { const file = b[f.key]; Object.assign(b, await cfg.onFile?.(file)); b[f.key] = (await api.upload(file)).data.id; }
    if (cfg.beforeSave) b = (await cfg.beforeSave(b, old, user)) ?? b;
    return id ? api.update(cfg.collection, id, b) : api.create(cfg.collection, b);
  } });
  const remove = useMutation({ mutationFn: (id) => api.remove(cfg.collection, id), onSuccess: done });
  const edit = useCallback((r) => setForm({ row: r }), []); const ask = useCallback((r) => setDel(r), []); const show = useCallback((r) => setView(r), []);
  const columns = useMemo(() => {
    const cols = fields.filter((f) => f.list !== false).map((f, i) => ({ id: f.key, header: f.label,
      accessorFn: (r) => { const x = r[f.key]; if (f.type === 'checkbox') return x ? 'Yes' : 'No'; if (x == null || x === '') return '';
        return f.type === 'rel' ? labels[relFields.indexOf(f)]?.get(rid(x)) ?? '' : f.type === 'select' ? nice(x) : f.type === 'date' || f.type === 'datetime-local' ? fmt(x) : f.type === 'file' ? 'PDF' : String(x); },
      enableSorting: f.type !== 'rel' && f.type !== 'file',
      ...(i === 0 && cfg.parts && { cell: ({ row, getValue }) => <Link to={`${cfg.path}/${row.original.id}`}>{getValue()}</Link> }) }));
    if (canU || canD || cfg.fileField) cols.push({ id: '_a', header: 'Actions', enableSorting: false, cell: ({ row }) => <span className="row">
      {cfg.fileField && row.original[cfg.fileField] && <button className="link" onClick={() => show(row.original)}>View</button>}
      {canU && (cfg.rowCan?.('update', row.original, user, role) ?? true) && <button className="link" onClick={() => edit(row.original)}>Edit</button>}{canD && (cfg.rowCan?.('delete', row.original, user, role) ?? true) && <button className="link" onClick={() => ask(row.original)}>Delete</button>}</span> });
    return cols;
  }, [cfg, fields, labels, relFields, canU, canD, edit, ask, show, user, role]);
  const table = useReactTable({ data: list, columns, state: { sorting }, onSortingChange: (u) => { setSorting(u); setPage(1); }, manualSorting: true, getCoreRowModel: getCoreRowModel() });
  return (
    <>
      {!parent && <PageHeading eyebrow={[cfg.group || 'Records', cfg.title]} title={cfg.title} desc={cfg.desc}>{canC && <button className="btn" onClick={() => setForm({ row: null })}><Plus size={15} /> Add</button>}</PageHeading>}
      {!parent && cfg.insights && <cfg.insights />}
      <Card title={parent ? cfg.title : undefined} actions={parent && canC && <button className="btn sm" onClick={() => setForm({ row: null })}><Plus size={14} /> Add</button>}>
        {!parent && <div className="filter-bar"><label className="top-search" style={{ width: '100%', maxWidth: 360 }}><Search size={15} /><input type="search" aria-label={`Search ${cfg.title}`} placeholder="Search…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></label>{cfg.card && <div className="seg2" role="group" aria-label="View"><button className={mode === 'cards' ? 'on' : ''} aria-pressed={mode === 'cards'} onClick={() => { setMode('cards'); setSize(12); setPage(1); }}><LayoutGrid size={14} /> Cards</button><button className={mode === 'table' ? 'on' : ''} aria-pressed={mode === 'table'} onClick={() => { setMode('table'); setSize(25); setPage(1); }}><Rows3 size={14} /> Table</button></div>}</div>}
        {cfg.summary && rows.data && <p className="muted" aria-live="polite">{cfg.summary(list)}</p>}
        <ErrorMsg error={rows.error} />
        {rows.isLoading ? <Loading /> : mode === 'cards' && cfg.card ? <div className="card-grid">{list.map((r) => <cfg.card key={r.id} row={r} stats={stats.data?.[r.id]} onEdit={canU && (cfg.rowCan?.('update', r, user, role) ?? true) ? () => edit(r) : undefined} onDelete={canD ? () => ask(r) : undefined} />)}{!list.length && <p className="muted pad">No records.</p>}</div> : <div className="scroll"><table className="stack">
          <thead>{table.getHeaderGroups().map((g) => <tr key={g.id}>{g.headers.map((h) => <th key={h.id} aria-sort={{ asc: 'ascending', desc: 'descending' }[h.column.getIsSorted()] || 'none'}>
            {h.column.getCanSort() ? <button className="link" onClick={h.column.getToggleSortingHandler()}>{flexRender(h.column.columnDef.header, h.getContext())}{{ asc: ' ▲', desc: ' ▼' }[h.column.getIsSorted()] || ''}</button> : flexRender(h.column.columnDef.header, h.getContext())}</th>)}</tr>)}</thead>
          <tbody>{table.getRowModel().rows.map((r) => <tr key={r.id}>{r.getVisibleCells().map((c) => <td key={c.id} data-label={c.column.columnDef.header}>{flexRender(c.column.columnDef.cell ?? ((x) => x.getValue()), c.getContext())}</td>)}</tr>)}</tbody>
        </table>{!table.getRowModel().rows.length && <p className="muted pad">No records.</p>}</div>}
        {!rows.isLoading && <Pagination page={page} size={size} total={total} onPage={setPage} onSize={(n) => { setSize(n); setPage(1); }} sizes={mode === 'cards' ? [12, 24, 48] : parent ? [10, 25, 50] : [10, 25, 50, 100]} />}
      </Card>
      <Dialog open={!!form} onClose={() => setForm(null)} title={form?.row ? `Edit ${cfg.title}` : `Add ${cfg.title}`}>
        {form && <RecordForm key={form.row?.id ?? 'new'} fields={fields} options={options} row={form.row} defaults={defaults} save={save} onClose={() => setForm(null)} />}
      </Dialog>
      <Dialog open={!!del} onClose={() => setDel(null)} title="Delete record?">
        <p>This cannot be undone.</p><ErrorMsg error={remove.error} />
        <div className="row end"><button className="btn ghost" onClick={() => setDel(null)}>Cancel</button><button className="btn" disabled={remove.isPending} onClick={() => remove.mutate(del.id)}>Delete</button></div>
      </Dialog>
      <Dialog wide open={!!view} onClose={() => setView(null)} title={view?.title || 'Document'}>
        {view && <PdfViewer fileId={view[cfg.fileField]} title={view.title || 'Document'} />}<div className="row end"><button className="btn ghost" onClick={() => setView(null)}>Close</button></div>
      </Dialog>
    </>
  );
}
