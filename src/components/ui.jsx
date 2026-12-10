import { memo, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { STATUS } from '../lib/workflow';

export const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { dateStyle: 'medium' }) : '—');
export const StatusBadge = memo(function StatusBadge({ code }) {
  const [label, color] = STATUS[code] || [code, '#718096'];
  return <span className="badge" style={{ '--c': color }}><i className="dot-s" />{label}</span>;
});
// eyebrow = breadcrumb array, e.g. ['Operations', 'Sessions']
export const PageHeading = ({ eyebrow, title, desc, children }) => (
  <div className="page-heading"><div>
    {eyebrow && <div className="eyebrow">{eyebrow.map((e, i) => <span key={e} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>{i > 0 && <ChevronRight size={13} />}{e}</span>)}</div>}
    <h1>{title}</h1>{desc && <p>{desc}</p>}</div>{children && <div className="heading-actions">{children}</div>}</div>
);
export const Card = ({ title, subtitle, actions, children, className = '' }) => (
  <section className={`card ${className}`}>{title && <header><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{actions}</header>}{children}</section>
);
export const Stat = memo(function Stat({ label, value, hint, to, tone = '', icon: Icon }) {
  const body = <>{Icon && <span className="stat-ic"><Icon size={18} /></span>}<span><span className="stat-n">{value}</span><span className="stat-l">{label}</span>{hint && <small>{hint}</small>}</span></>;
  return to ? <Link className={`stat ${tone}`} to={to}>{body}</Link> : <div className={`stat ${tone}`}>{body}</div>;
});
export const Loading = () => <p role="status" className="muted pad">Loading…</p>;
export const ErrorMsg = ({ error }) => (error ? <p role="alert" className="err">{error.message}</p> : null);
export function Dialog({ open, onClose, title, children, wide }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return <dialog ref={ref} className={wide ? 'wide' : undefined} onClose={onClose} aria-labelledby="dlg-title"><h2 id="dlg-title">{title}</h2>{children}</dialog>;
}
