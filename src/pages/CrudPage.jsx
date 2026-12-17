import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { Check, LayoutGrid, Plus, Rows3, Search } from 'lucide-react';
import { api, assetUrl } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Card, Dialog, ErrorMsg, Loading, MemberAvatar, PageHeading, fmt } from '../components/ui';
import PdfViewer from '../components/PdfViewer';
import Pagination from '../components/Pagination';
import RelSelect from '../components/RelSelect';
import { useDebounced } from '../lib/hooks';
import { buildDirectusSearchFilter } from '../lib/search';

const nice = (s) => String(s).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const norm = (f, v) => (v == null ? '' : f.type === 'date' ? String(v).slice(0, 10) : f.type === 'datetime-local' ? String(v).slice(0, 16) : f.type === 'rel' ? v.id ?? v : v);
const rid = (x) => x?.id ?? x;
const relLabelOf = (f, x) => {
  if (!x || typeof x !== 'object') return null;
  if (f.rel.collection === 'directus_users') {
    return x[f.rel.label] || [x.first_name, x.last_name].filter(Boolean).join(' ') || x.email || null;
  }
  return x[f.rel.label] ?? null;
};

function ImagePicker({ id, value, required, onChange }) {
  const [preview, setPreview] = useState('');
  useEffect(() => {
    if (value instanceof File) {
      const u = URL.createObjectURL(value);
      setPreview(u);
      return () => URL.revokeObjectURL(u);
    }
    setPreview(value ? assetUrl(value, { width: 160, height: 160, fit: 'cover', quality: 80 }) : '');
    return undefined;
  }, [value]);

  return (
    <div className="img-pick">
      {preview ? (
        <img className="img-pick-preview" src={preview} alt="Avatar preview" />
      ) : (
        <MemberAvatar name="Member" size="md" />
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 180 }}>
        <input
          id={id}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          required={required && !value}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onChange(f);
          }}
        />
        {value && (
          <button type="button" className="link" style={{ alignSelf: 'flex-start' }} onClick={() => onChange(null)}>
            Remove photo
          </button>
        )}
      </div>
    </div>
  );
}

const Field = memo(function Field({ f, value, onChange, options }) {
  const id = `f-${f.key}`;
  const c = {
    id,
    required: f.required,
    value: value ?? '',
    onChange: (e) => onChange(f.key, e.target.value),
    ...(f.min != null ? { min: f.min } : {}),
    ...(f.max != null ? { max: f.max } : {}),
  };
  if (f.type === 'checkbox') {
    return (
      <label className="check">
        <input type="checkbox" checked={!!value} onChange={(e) => onChange(f.key, e.target.checked)} />
        <span>{f.label}</span>
      </label>
    );
  }
  const spanCls = f.full || f.type === 'textarea' || f.type === 'file' || f.type === 'image' ? 'span2' : undefined;
  if (f.type === 'rel') {
    return (
      <label htmlFor={id} className={spanCls}>
        {f.label}{f.required && ' *'}
        <RelSelect id={id} collection={f.rel.collection} labelField={f.rel.label} sub={f.rel.sub} value={value} required={f.required} onChange={(v) => onChange(f.key, v)} />
        {f.hint && <span className="field-hint">{f.hint}</span>}
      </label>
    );
  }
  if (f.type === 'image') {
    return (
      <div className={spanCls}>
        <label htmlFor={id}>{f.label}{f.required && ' *'}</label>
        <ImagePicker id={id} value={value} required={f.required} onChange={(val) => onChange(f.key, val)} />
        {f.hint && <span className="field-hint">{f.hint}</span>}
      </div>
    );
  }
  const input = f.type === 'textarea' ? <textarea rows={3} {...c} />
    : f.type === 'select' ? <select {...c}><option value="">—</option>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
    : f.type === 'file' ? <input id={id} type="file" accept="application/pdf" required={f.required} onChange={(e) => onChange(f.key, e.target.files[0])} />
    : <input type={f.type || 'text'} {...c} />;
  return (
    <label htmlFor={id} className={spanCls}>
      {f.label}{f.required && ' *'}
      {input}
      {f.hint && <span className="field-hint">{f.hint}</span>}
    </label>
  );
});

function RecordForm({ fields, options, row, defaults, save, onClose }) {
  const shown = fields.filter((f) => f.form !== false);
  const [v, setV] = useState(() => Object.fromEntries(shown.map((f) => [
    f.key,
    row
      ? (row[f.key] == null ? (f.default ?? '') : norm(f, row[f.key]))
      : (defaults?.[f.key] ?? f.default ?? ''),
  ])));
  const onChange = useCallback((k, val) => setV((s) => ({ ...s, [k]: val })), []);
  const submit = (e) => {
    e.preventDefault();
    const body = {};
    shown.forEach((f) => {
      let x = v[f.key];
      if (x === '' || x === undefined) x = f.type === 'checkbox' ? false : null;
      if (f.type === 'number' && x !== null) x = Number(x);
      if ((f.type === 'file' || f.type === 'image') && !(x instanceof File)) {
        if (x === null && row?.[f.key]) body[f.key] = null;
        return;
      }
      body[f.key] = x;
    });
    save.mutate({ id: row?.id, old: row, body: row ? body : { ...defaults, ...body } });
  };
  return (
    <form className="form-grid" onSubmit={submit}>
      {shown.map((f) => <Field key={f.key} f={f} value={v[f.key]} onChange={onChange} options={options[f.key]} />)}
      <ErrorMsg error={save.error} />
      <div className="dlg-foot">
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn" disabled={save.isPending}>{save.isPending ? 'Saving…' : row ? 'Save changes' : 'Create record'}</button>
      </div>
    </form>
  );
}

// parent = { key, id, hide?, defaults?, canEdit? } embeds the table in a detail page, filtered to and linked with that parent.
export default function CrudPage({ cfg, parent }) {
  const { user, role } = useAuth();
  const qc = useQueryClient();
  const can = (a) => !cfg.readOnly && !!cfg.roles[a]?.includes(role);
  const ov = parent && 'canEdit' in parent ? !!parent.canEdit && !cfg.readOnly : null;
  const canC = parent && 'canCreate' in parent ? !!parent.canCreate && !cfg.readOnly : (ov ?? can('create'));
  const canU = parent && 'canUpdate' in parent ? !!parent.canUpdate && !cfg.readOnly : (ov ?? can('update'));
  const canD = parent && 'canDelete' in parent ? !!parent.canDelete && !cfg.readOnly : (ov ?? can('delete'));
  const fields = useMemo(() => cfg.fields.filter((f) => f.key !== parent?.key && !parent?.hide?.includes(f.key)), [cfg, parent]);
  const scope = useMemo(() => {
    const s = { ...cfg.scope?.(user, role), ...(parent && { [parent.key]: { _eq: parent.id } }) };
    return Object.keys(s).length ? s : undefined;
  }, [cfg, user, role, parent]);
  const defaults = useMemo(() => ({ ...cfg.defaults?.(user), ...(parent && { [parent.key]: parent.id, ...parent.defaults }) }), [cfg, user, parent]);
  const [search, setSearch] = useState('');
  const dq = useDebounced(search, 300);
  const [mode, setMode] = useState(cfg.card && !parent ? 'cards' : 'table');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(parent ? 10 : cfg.card ? 12 : 25);
  const [sorting, setSorting] = useState([]);
  const sort = cfg.sortRelation ? undefined : (sorting[0] ? `${sorting[0].desc ? '-' : ''}${sorting[0].id}` : cfg.sort);

  const effectiveFilter = useMemo(() => {
    if (!dq) return scope;
    if (cfg.searchFields?.length) return buildDirectusSearchFilter(dq, cfg.searchFields, scope);
    return scope;
  }, [cfg.searchFields, dq, scope]);

  const visibleRelFields = useMemo(() => fields.filter((f) => f.type === 'rel' && f.list !== false), [fields]);
  const rowFields = useMemo(() => {
    if (!visibleRelFields.length) return undefined;
    const extra = visibleRelFields.flatMap((f) => (
      f.rel.collection === 'directus_users'
        ? [`${f.key}.id`, `${f.key}.${f.rel.label}`, `${f.key}.last_name`, `${f.key}.email`]
        : [`${f.key}.id`, `${f.key}.${f.rel.label}`, ...(f.rel.collection === 'lt_members' ? [`${f.key}.sort_order`] : [])]
    ));
    return ['*', ...extra].join(',');
  }, [visibleRelFields]);

  const rows = useQuery({
    queryKey: ['crud', cfg.collection, effectiveFilter ?? null, !cfg.searchFields?.length ? dq : '', page, size, sort ?? null, rowFields ?? null],
    placeholderData: keepPreviousData,
    queryFn: () => api.items(cfg.collection, {
      ...(rowFields && { fields: rowFields }),
      filter: effectiveFilter,
      sort,
      search: !cfg.searchFields?.length && dq ? dq : undefined,
      limit: cfg.sortRelation ? -1 : size,
      page: cfg.sortRelation ? undefined : page,
      meta: 'filter_count',
    }),
    select: (r) => ({ list: cfg.transform ? cfg.transform(r.data) : r.data, total: r.meta?.filter_count ?? r.data.length }),
  });
  const relationMembers = useQuery({
    queryKey: ['crud-sort-members', cfg.sortRelation?.key || null],
    enabled: !!cfg.sortRelation,
    queryFn: () => api.items('lt_members', {
      fields: 'id,full_name,sort_order',
      sort: 'sort_order',
      limit: -1,
    }),
    select: (r) => r.data,
  });
  const list = useMemo(() => {
    const base = rows.data?.list ?? [];
    if (!cfg.sortRelation) return base;
    const { key, sortField = 'sort_order', labelField = 'full_name' } = cfg.sortRelation;
    const memberMap = new Map((relationMembers.data || []).map((member) => [member.id, member]));
    return [...base].sort((a, b) => {
      const aid = rid(a[key]);
      const bid = rid(b[key]);
      const am = typeof a[key] === 'object' && a[key] ? a[key] : memberMap.get(aid);
      const bm = typeof b[key] === 'object' && b[key] ? b[key] : memberMap.get(bid);
      const aMember = memberMap.get(aid) || am;
      const bMember = memberMap.get(bid) || bm;
      const ao = Number(aMember?.[sortField]);
      const bo = Number(bMember?.[sortField]);
      const an = Number.isFinite(ao) ? ao : 999;
      const bn = Number.isFinite(bo) ? bo : 999;
      return an - bn
        || String(aMember?.[labelField] || am?.[labelField] || '').localeCompare(
          String(bMember?.[labelField] || bm?.[labelField] || ''),
          undefined,
          { numeric: true }
        )
        || String(aid || '').localeCompare(String(bid || ''));
    });
  }, [rows.data?.list, relationMembers.data, cfg.sortRelation]);
  const total = cfg.sortRelation ? list.length : (rows.data?.total ?? 0);

  const stats = useQuery({
    queryKey: ['crud-enrich', cfg.collection, list.map((r) => r.id).join(',')],
    enabled: !!cfg.enrich && mode === 'cards' && list.length > 0,
    staleTime: 60_000,
    queryFn: () => cfg.enrich(list),
  });

  const relCacheRef = useRef(new Map());
  list.forEach((r) => {
    visibleRelFields.forEach((f) => {
      const val = r[f.key];
      const id = rid(val);
      const lbl = relLabelOf(f, val);
      if (id && lbl != null && lbl !== '') {
        relCacheRef.current.set(`${f.rel.collection}:${f.rel.label}:${id}`, String(lbl));
      }
    });
  });

  const labelQueries = useQueries({
    queries: visibleRelFields.map((f) => {
      const ids = [...new Set(
        list
          .filter((r) => {
            const val = r[f.key];
            const id = rid(val);
            return id && relLabelOf(f, val) == null;
          })
          .map((r) => rid(r[f.key]))
          .filter(Boolean)
      )].sort();
      const qFields = f.rel.collection === 'directus_users' ? `id,${f.rel.label},last_name,email` : `id,${f.rel.label}`;
      return {
        queryKey: ['rel-labels', f.rel.collection, f.rel.label, ids.join(',')],
        enabled: ids.length > 0,
        placeholderData: keepPreviousData,
        staleTime: 60_000,
        queryFn: () => api.items(f.rel.collection, { filter: { id: { _in: ids } }, fields: qFields, limit: -1 }),
        select: (r) => new Map(r.data.map((x) => [x.id, relLabelOf(f, x)])),
      };
    }),
  });

  labelQueries.forEach((q, idx) => {
    const f = visibleRelFields[idx];
    if (!f || !q.data) return;
    q.data.forEach((lbl, id) => {
      if (lbl != null && lbl !== '') {
        relCacheRef.current.set(`${f.rel.collection}:${f.rel.label}:${id}`, String(lbl));
      }
    });
  });

  const options = useMemo(() => Object.fromEntries(fields.filter((f) => f.type === 'select').map((f) => [f.key, f.options.map((o) => ({ value: o, label: nice(o) }))])), [fields]);
  const [form, setForm] = useState(null);
  const [del, setDel] = useState(null);
  const [view, setView] = useState(null);

  const done = () => {
    relCacheRef.current.clear();
    ['crud', 'crud-enrich', 'insight', 'documents', 'measures', 'measure', 'history', 'live', 'dash', 'rel-all', 'rel-count', 'rel-search', 'rel-labels'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    setForm(null);
    setDel(null);
  };

  const save = useMutation({
    onSuccess: done,
    mutationFn: async ({ id, body, old }) => {
      let b = { ...body };
      for (const f of cfg.fields) {
        if ((f.type === 'file' || f.type === 'image') && b[f.key] instanceof File) {
          const file = b[f.key];
          if (f.type === 'file' && cfg.onFile) Object.assign(b, await cfg.onFile(file));
          b[f.key] = (await api.upload(file)).data.id;
        }
      }
      if (cfg.beforeSave) b = (await cfg.beforeSave(b, old, user)) ?? b;
      const res = id ? await api.update(cfg.collection, id, b) : await api.create(cfg.collection, b);
      if (cfg.afterSave) await cfg.afterSave(res?.data ?? b, { id, body: b, old, user });
      return res;
    },
  });

  const markReceived = useMutation({
    onSuccess: done,
    mutationFn: async (r) => {
      const patch = {
        date_received: new Date().toISOString().slice(0, 10),
        received_by: r.received_by || [user.first_name, user.last_name].filter(Boolean).join(' ') || r.to_unit,
      };
      const res = await api.update(cfg.collection, r.id, patch);
      if (cfg.afterSave) await cfg.afterSave(res?.data ?? { ...r, ...patch }, { id: r.id, body: patch, old: r, user });
      return res;
    },
  });

  const remove = useMutation({ mutationFn: (id) => api.remove(cfg.collection, id), onSuccess: done });
  const edit = useCallback((r) => setForm({ row: r }), []);
  const ask = useCallback((r) => setDel(r), []);
  const show = useCallback((r) => setView(r), []);

  const isMovement = cfg.collection === 'lt_document_movements';

  const labelMaps = useMemo(() => labelQueries.map((q) => q.data), [labelQueries]);
  const labelLoading = useMemo(() => labelQueries.map((q) => q.isLoading), [labelQueries]);

  const columns = useMemo(() => {
    const cols = fields.filter((f) => f.list !== false).map((f, i) => ({
      id: f.key,
      header: f.label,
      accessorFn: (r) => {
        const x = r[f.key];
        if (f.type === 'checkbox') return x ? 'Yes' : 'No';
        if (x == null || x === '') return '';
        if (f.type === 'rel') {
          const inline = relLabelOf(f, x);
          if (inline != null && inline !== '') return String(inline);
          const relIdx = visibleRelFields.indexOf(f);
          const id = rid(x);
          const fromMap = relIdx >= 0 ? labelMaps[relIdx]?.get(id) : null;
          if (fromMap != null && fromMap !== '') return String(fromMap);
          const cached = id ? relCacheRef.current.get(`${f.rel.collection}:${f.rel.label}:${id}`) : null;
          if (cached != null && cached !== '') return cached;
          return relIdx >= 0 && labelLoading[relIdx] ? '…' : '';
        }
        return f.type === 'select' ? nice(x)
          : f.type === 'date' || f.type === 'datetime-local' ? fmt(x)
          : f.type === 'file' ? 'PDF'
          : String(x);
      },
      enableSorting: f.type !== 'rel' && f.type !== 'file' && f.type !== 'image',
      ...(i === 0 && cfg.parts && {
        cell: ({ row, getValue }) => (
          <Link to={`${cfg.path}/${row.original.id}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            {cfg.collection === 'lt_members' && <MemberAvatar member={row.original} size="sm" />}
            <span>{getValue() || '—'}</span>
          </Link>
        ),
      }),
      ...(f.key === 'measure' && !cfg.parts && {
        cell: ({ row, getValue }) => (rid(row.original.measure) ? <Link to={`/measures/${rid(row.original.measure)}`}>{getValue() || 'View'}</Link> : '—'),
      }),
      ...(isMovement && f.key === 'date_received' && {
        cell: ({ row, getValue }) => (row.original.date_received ? getValue() : <span className="badge" style={{ '--c': '#b7791f' }}>In transit</span>),
      }),
    }));
    if (canU || canD || cfg.fileField) {
      cols.push({
        id: '_a',
        header: 'Actions',
        enableSorting: false,
        cell: ({ row }) => (
          <span className="row crud-row-actions" style={{ margin: 0 }}>
            {isMovement && canU && !row.original.date_received && (
              <button className="link" disabled={markReceived.isPending} onClick={() => markReceived.mutate(row.original)}>
                <Check size={13} style={{ verticalAlign: 'text-bottom' }} /> Mark received
              </button>
            )}
            {cfg.fileField && row.original[cfg.fileField] && <button className="link" onClick={() => show(row.original)}>View</button>}
            {canU && (cfg.rowCan?.('update', row.original, user, role) ?? true) && <button className="link" onClick={() => edit(row.original)}>Edit</button>}
            {canD && (cfg.rowCan?.('delete', row.original, user, role) ?? true) && <button className="link" onClick={() => ask(row.original)}>Delete</button>}
          </span>
        ),
      });
    }
    return cols;
  }, [cfg, fields, labelMaps, labelLoading, visibleRelFields, canU, canD, edit, ask, show, user, role, isMovement, markReceived]);

  const table = useReactTable({
    data: list,
    columns,
    state: { sorting },
    onSortingChange: (u) => { setSorting(u); setPage(1); },
    manualSorting: true,
    getCoreRowModel: getCoreRowModel(),
  });

  const delLabel = del ? (del.title || del.full_name || del.name || del.reference_no || del.ngo_name || del.to_unit || 'this record') : '';

  return (
    <>
      {!parent && (
        <PageHeading eyebrow={[cfg.group || 'Records', cfg.title]} title={cfg.title} desc={cfg.desc}>
          {canC && <button className="btn" onClick={() => setForm({ row: null })}><Plus size={15} /> Add</button>}
        </PageHeading>
      )}
      {!parent && cfg.insights && <cfg.insights />}
      <Card title={parent ? cfg.title : undefined} actions={parent && canC && <button className="btn sm" onClick={() => setForm({ row: null })}><Plus size={14} /> Add</button>}>
        {!parent && (
          <div className="filter-bar">
            <div className="row">
              <label className="top-search" style={{ width: '100%', maxWidth: 360 }}>
                <Search size={15} />
                <input type="search" aria-label={`Search ${cfg.title}`} placeholder="Search all keywords…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
              </label>
              {cfg.card && (
                <div className="seg2" role="group" aria-label="View">
                  <button className={mode === 'cards' ? 'on' : ''} aria-pressed={mode === 'cards'} onClick={() => { setMode('cards'); setSize(12); setPage(1); }}><LayoutGrid size={14} /> Cards</button>
                  <button className={mode === 'table' ? 'on' : ''} aria-pressed={mode === 'table'} onClick={() => { setMode('table'); setSize(25); setPage(1); }}><Rows3 size={14} /> Table</button>
                </div>
              )}
            </div>
          </div>
        )}
        {cfg.summary && rows.data && <p className="muted" aria-live="polite">{cfg.summary(list)}</p>}
        <ErrorMsg error={rows.error || markReceived.error} />
        {rows.isLoading ? <Loading /> : mode === 'cards' && cfg.card ? (
          <div className="card-grid">
            {list.map((r) => (
              <cfg.card
                key={r.id}
                row={r}
                stats={stats.data?.[r.id]}
                onEdit={canU && (cfg.rowCan?.('update', r, user, role) ?? true) ? () => edit(r) : undefined}
                onDelete={canD ? () => ask(r) : undefined}
              />
            ))}
            {!list.length && <p className="muted pad">No records.</p>}
          </div>
        ) : (
          <div className="scroll">
            <table className="stack">
              <thead>
                {table.getHeaderGroups().map((g) => (
                  <tr key={g.id}>
                    {g.headers.map((h) => (
                      <th key={h.id} className={h.column.id === '_a' ? 'crud-actions-col' : undefined} aria-sort={{ asc: 'ascending', desc: 'descending' }[h.column.getIsSorted()] || 'none'}>
                        {h.column.getCanSort() ? (
                          <button className="link" onClick={h.column.getToggleSortingHandler()}>
                            {flexRender(h.column.columnDef.header, h.getContext())}
                            {{ asc: ' ▲', desc: ' ▼' }[h.column.getIsSorted()] || ''}
                          </button>
                        ) : flexRender(h.column.columnDef.header, h.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.map((r) => (
                  <tr key={r.id}>
                    {r.getVisibleCells().map((c) => (
                      <td key={c.id} className={c.column.id === '_a' ? 'crud-actions-col' : undefined} data-label={c.column.columnDef.header}>
                        {flexRender(c.column.columnDef.cell ?? ((x) => { const val = x.getValue(); return val === '' || val == null ? '—' : val; }), c.getContext())}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {!table.getRowModel().rows.length && <p className="muted pad">No records.</p>}
          </div>
        )}
        {!rows.isLoading && !cfg.sortRelation && (
          <Pagination
            page={page}
            size={size}
            total={total}
            onPage={setPage}
            onSize={(n) => { setSize(n); setPage(1); }}
            sizes={mode === 'cards' ? [12, 24, 48] : parent ? [10, 25, 50] : [10, 25, 50, 100]}
          />
        )}
      </Card>

      <Dialog
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.row ? `Edit ${cfg.title}` : `Add ${cfg.title}`}
        subtitle={cfg.desc}
      >
        {form && <RecordForm key={form.row?.id ?? 'new'} fields={fields} options={options} row={form.row} defaults={defaults} save={save} onClose={() => setForm(null)} />}
      </Dialog>

      <Dialog open={!!del} onClose={() => setDel(null)} title="Confirm deletion" subtitle={cfg.title}>
        <p>Remove <strong>{delLabel}</strong>? This action cannot be undone.</p>
        <ErrorMsg error={remove.error} />
        <div className="dlg-foot">
          <button type="button" className="btn ghost" onClick={() => setDel(null)}>Cancel</button>
          <button type="button" className="btn danger" disabled={remove.isPending} onClick={() => remove.mutate(del.id)}>
            {remove.isPending ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </Dialog>

      <Dialog wide open={!!view} onClose={() => setView(null)} title={view?.title || 'Document'}>
        {view && <PdfViewer fileId={view[cfg.fileField]} title={view.title || 'Document'} />}
        <div className="dlg-foot"><button type="button" className="btn ghost" onClick={() => setView(null)}>Close</button></div>
      </Dialog>
    </>
  );
}
