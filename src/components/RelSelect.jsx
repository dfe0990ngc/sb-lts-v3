import { memo, useEffect, useId, useRef, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { api } from '../api/client';
import { useDebounced } from '../lib/hooks';

export const SMALL_LIMIT = 50; // up to this many records: a plain dropdown. More: searchable async combobox.
export const PAGE = 20;        // combobox shows at most this many results per search
const fieldsOf = (label, sub) => ['id', label, sub].filter(Boolean).join(',');
const text = (o, label, sub) => (sub && o[sub] ? `${o[label]} — ${String(o[sub]).slice(0, 70)}` : String(o[label] ?? o.id));

function Small({ collection, labelField, sub, value, onChange, required, filter, id }) {
  const q = useQuery({ queryKey: ['rel-all', collection, filter ?? null, labelField, sub ?? null], staleTime: 60_000, queryFn: () => api.items(collection, { filter, fields: fieldsOf(labelField, sub), limit: SMALL_LIMIT }), select: (r) => r.data });
  return <select id={id} required={required} value={value ?? ''} onChange={(e) => onChange(e.target.value)}><option value="">—</option>{(q.data || []).map((o) => <option key={o.id} value={o.id}>{text(o, labelField, sub)}</option>)}</select>;
}

// Server-side search, debounced 300 ms, max 20 results per request. Keyboard: ↑ ↓ Enter Esc.
function Combo({ collection, labelField, sub, value, onChange, required, filter, id }) {
  const listId = useId(); const inputRef = useRef(null); const wrap = useRef(null);
  const [term, setTerm] = useState(''); const [open, setOpen] = useState(false); const [hi, setHi] = useState(0);
  const dq = useDebounced(term, 300);
  const sel = useQuery({ queryKey: ['rel-one', collection, value], enabled: !!value, staleTime: 5 * 60_000, queryFn: () => api.item(collection, value, { fields: fieldsOf(labelField, sub) }), select: (r) => r.data });
  const res = useQuery({ queryKey: ['rel-search', collection, filter ?? null, dq], enabled: open, staleTime: 30_000, placeholderData: keepPreviousData, queryFn: () => api.items(collection, { filter, search: dq || undefined, fields: fieldsOf(labelField, sub), limit: PAGE }), select: (r) => r.data });
  const opts = res.data || [];
  useEffect(() => setHi(0), [dq, open]);
  useEffect(() => { inputRef.current?.setCustomValidity(required && !value ? 'Choose an item from the list' : ''); });
  useEffect(() => {
    if (!open) return undefined;
    const h = (e) => { if (!wrap.current?.contains(e.target)) { setOpen(false); setTerm(''); } };
    document.addEventListener('pointerdown', h); return () => document.removeEventListener('pointerdown', h);
  }, [open]);
  const pick = (o) => { onChange(o ? o.id : ''); setOpen(false); setTerm(''); };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, opts.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter' && open && opts[hi]) { e.preventDefault(); pick(opts[hi]); }
    else if (e.key === 'Escape') { setOpen(false); setTerm(''); }
  };
  const shown = open ? term : value && sel.data ? text(sel.data, labelField, sub) : '';
  return (
    <div className="combo" ref={wrap}>
      <input ref={inputRef} id={id} role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={open && opts[hi] ? `${listId}-${hi}` : undefined} autoComplete="off"
        value={shown} placeholder={value ? '' : 'Type to search…'} onFocus={() => setOpen(true)} onChange={(e) => { setTerm(e.target.value); setOpen(true); }} onKeyDown={onKey} />
      {value && <button type="button" className="icon-btn combo-x" aria-label="Clear selection" onClick={() => pick(null)}><X size={14} /></button>}
      {open && <ul id={listId} role="listbox" className="combo-list">
        {res.isFetching && !opts.length && <li className="muted small combo-note">Searching…</li>}
        {opts.map((o, i) => <li key={o.id} id={`${listId}-${i}`} role="option" aria-selected={i === hi} className={i === hi ? 'hi' : ''} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(o)}>{text(o, labelField, sub)}</li>)}
        {!res.isFetching && !opts.length && <li className="muted small combo-note">No matches</li>}
        {opts.length >= PAGE && <li className="muted small combo-note">Showing the first {PAGE}. Keep typing to narrow down.</li>}
      </ul>}
    </div>
  );
}

// Drop-in relation picker: plain <select> for small collections, searchable async combobox once a collection holds more than 50 records.
export default memo(function RelSelect(props) {
  const count = useQuery({ queryKey: ['rel-count', props.collection, props.filter ?? null], staleTime: 5 * 60_000, queryFn: () => api.items(props.collection, { filter: props.filter, fields: 'id', limit: 1, meta: 'filter_count' }), select: (r) => r.meta?.filter_count ?? r.data.length });
  if (count.isLoading) return <select id={props.id} disabled><option>Loading…</option></select>;
  return (count.data ?? 0) > SMALL_LIMIT ? <Combo {...props} /> : <Small {...props} />;
});
