import { ChevronLeft, ChevronRight } from 'lucide-react';

const pageList = (p, n) => {
  if (n <= 7) return Array.from({ length: n }, (_, i) => i + 1);
  const s = [...new Set([1, n, p - 1, p, p + 1])].filter((x) => x >= 1 && x <= n).sort((a, b) => a - b);
  return s.flatMap((x, i) => (i && x - s[i - 1] > 1 ? ['…', x] : [x]));
};
// Server-side pagination control: page numbers, prev/next, page size.
export default function Pagination({ page, size, total, onPage, onSize, sizes = [10, 25, 50, 100] }) {
  if (total <= Math.min(...sizes) && page === 1) return null;
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <nav className="pager" aria-label="Pagination">
      <span className="muted small" aria-live="polite">Showing {total ? (page - 1) * size + 1 : 0}–{Math.min(total, page * size)} of {total}</span>
      <div className="pager-btns">
        <button className="icon-btn" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft size={16} /></button>
        {pageList(page, pages).map((n, i) => (n === '…' ? <span key={`g${i}`} className="muted">…</span>
          : <button key={n} className={n === page ? 'on' : ''} aria-current={n === page ? 'page' : undefined} aria-label={`Page ${n}`} onClick={() => onPage(n)}>{n}</button>))}
        <button className="icon-btn" aria-label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)}><ChevronRight size={16} /></button>
      </div>
      <label className="small pager-size">Per page<select value={size} onChange={(e) => onSize(Number(e.target.value))}>{sizes.map((s) => <option key={s}>{s}</option>)}</select></label>
    </nav>
  );
}
