import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { api } from '../api/client';
import { useDebounced } from '../lib/hooks';
import { buildDirectusSearchFilter } from '../lib/search';

export const PAGE = 25;

const DEFAULT_SEARCH_FIELDS = {
  lt_measures: ['reference_no', 'title', 'summary', 'author.full_name'],
  lt_members: ['full_name', 'position', 'email', 'sort_order'],
  lt_documents: ['title', 'extracted_text', 'doc_type', 'physical_location'],
  lt_sessions: ['session_no', 'type', 'venue', 'date'],
  lt_committees: ['name', 'description', 'chair.full_name'],
  lt_barangays: ['name', 'punong_barangay', 'contact'],
  lt_barangay_submissions: ['reference_no', 'title', 'submission_type', 'barangay.name'],
  lt_ngo_applications: ['ngo_name', 'representative', 'accreditation_no'],
  lt_terms: ['name'],
  directus_users: ['first_name', 'last_name', 'email'],
};

const fieldsOf = (label, sub, collection) => ['id', label, sub, collection === 'lt_members' ? 'sort_order' : null].filter(Boolean).join(',');
const text = (o, label, sub) => (sub && o[sub] ? `${o[label]} — ${String(o[sub]).slice(0, 70)}` : String(o[label] ?? o.id));

// System-wide searchable multi-keyword combobox (AND-token full-text filter across all indexed fields).
export default memo(function RelSelect({ collection, labelField, sub, value, onChange, required, filter, searchFields, placeholder = 'Type keywords to search…', id }) {
  const listId = useId();
  const inputRef = useRef(null);
  const wrap = useRef(null);
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const dq = useDebounced(term, 220);

  const sFields = useMemo(() => {
    const base = searchFields?.length ? searchFields : (DEFAULT_SEARCH_FIELDS[collection] || [labelField, sub].filter(Boolean));
    return [...new Set([labelField, sub, ...base].filter(Boolean))];
  }, [searchFields, collection, labelField, sub]);

  const effectiveFilter = useMemo(
    () => buildDirectusSearchFilter(dq, sFields, filter),
    [dq, sFields, filter]
  );

  const sel = useQuery({
    queryKey: ['rel-one', collection, value],
    enabled: !!value,
    staleTime: 5 * 60_000,
    queryFn: () => api.item(collection, value, { fields: fieldsOf(labelField, sub, collection) }),
    select: (r) => r.data,
  });

  const res = useQuery({
    queryKey: ['rel-search', collection, effectiveFilter ?? null, labelField, sub ?? null],
    enabled: open,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    queryFn: () => api.items(collection, {
      filter: effectiveFilter,
      fields: fieldsOf(labelField, sub, collection),
      sort: collection === 'lt_members' ? 'sort_order' : undefined,
      limit: PAGE,
    }),
    select: (r) => r.data,
  });

  const opts = res.data || [];
  useEffect(() => setHi(0), [dq, open]);
  useEffect(() => {
    inputRef.current?.setCustomValidity(required && !value ? 'Choose an item from the list' : '');
  });
  useEffect(() => {
    if (!open) return undefined;
    const h = (e) => {
      if (!wrap.current?.contains(e.target)) {
        setOpen(false);
        setTerm('');
      }
    };
    document.addEventListener('pointerdown', h);
    return () => document.removeEventListener('pointerdown', h);
  }, [open]);

  const pick = (o) => {
    onChange(o ? o.id : '');
    setOpen(false);
    setTerm('');
  };

  const onKey = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setHi((h) => Math.min(h + 1, opts.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHi((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter' && open && opts[hi]) {
      e.preventDefault();
      pick(opts[hi]);
    } else if (e.key === 'Escape') {
      setOpen(false);
      setTerm('');
    }
  };

  const shown = open ? term : value && sel.data ? text(sel.data, labelField, sub) : '';

  return (
    <div className="combo" ref={wrap}>
      <input
        ref={inputRef}
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && opts[hi] ? `${listId}-${hi}` : undefined}
        autoComplete="off"
        value={shown}
        placeholder={value ? '' : placeholder}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setTerm(e.target.value);
          setOpen(true);
        }}
        onKeyDown={onKey}
      />
      {value && (
        <button type="button" className="icon-btn combo-x" aria-label="Clear selection" onClick={() => pick(null)}>
          <X size={14} />
        </button>
      )}
      {open && (
        <ul id={listId} role="listbox" className="combo-list">
          {res.isFetching && !opts.length && <li className="muted small combo-note">Searching…</li>}
          {opts.map((o, i) => (
            <li
              key={o.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === hi}
              className={i === hi ? 'hi' : ''}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => pick(o)}
            >
              {text(o, labelField, sub)}
            </li>
          ))}
          {!res.isFetching && !opts.length && <li className="muted small combo-note">No matches</li>}
          {opts.length >= PAGE && <li className="muted small combo-note">Showing top {PAGE} matches. Add keywords to narrow down.</li>}
        </ul>
      )}
    </div>
  );
});
