import { memo, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, X } from 'lucide-react';
import { assetUrl } from '../api/client';
import { STATUS } from '../lib/workflow';

export const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { dateStyle: 'medium' }) : '—');
export const StatusBadge = memo(function StatusBadge({ code }) {
  const [label, color] = STATUS[code] || [code, '#718096'];
  return <span className="badge" style={{ '--c': color }}><i className="dot-s" />{label}</span>;
});

const TONES = ['green', 'blue', 'amber', 'rose', 'teal', 'cyan'];
const toneOf = (id = '') => TONES[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length];
export const initialsOf = (name = '') => name.replace(/^hon\.?\s*/i, '').split(/\s+/).filter((w) => /^[A-Za-zÀ-ÿ]/.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

export const MemberAvatar = memo(function MemberAvatar({ member, name, avatar, id, size = 'md' }) {
  const [broken, setBroken] = useState(false);
  const fullName = member?.full_name || name || '';
  const av = member?.avatar ?? avatar;
  const src = !broken && av ? assetUrl(av, { width: 160, height: 160, fit: 'cover', quality: 80 }) : '';
  const cls = `avatar ${size === 'lg' ? 'lg' : size === 'sm' ? 'sm' : ''} t-${toneOf(member?.id ?? id ?? fullName)}`;
  if (src) {
    return <img className={`${cls} avatar-img`} src={src} alt={fullName || 'Member avatar'} loading="lazy" onError={() => setBroken(true)} />;
  }
  return <span className={cls} aria-hidden="true">{initialsOf(fullName)}</span>;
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
export function Dialog({ open, onClose, title, subtitle, children, wide }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className={wide ? 'wide' : undefined} onClose={onClose} aria-labelledby={titleId}>
      <div className="dlg-head">
        <div>
          <h2 id={titleId}>{title}</h2>
          {subtitle && <p className="dlg-sub">{subtitle}</p>}
        </div>
        <button type="button" className="icon-btn dlg-x" aria-label="Close dialog" onClick={onClose}><X size={18} /></button>
      </div>
      <div className="dlg-body">{children}</div>
    </dialog>
  );
}
