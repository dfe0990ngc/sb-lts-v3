import { memo } from 'react';
import { fileUrl } from '../api/client';

// Native browser PDF viewer: streams via HTTP range requests from Directus /assets and gives Ctrl+F page find.
export default memo(function PdfViewer({ fileId, title, search }) {
  const src = `${fileUrl(fileId)}${search ? `#search=${encodeURIComponent(search)}` : ''}`;
  return (
    <div className="pdf">
      <iframe title={`PDF preview: ${title}`} src={src} loading="lazy" referrerPolicy="no-referrer" allow="fullscreen" />
      <p className="muted small">Use Ctrl/⌘+F inside the viewer to find text on any page. <a href={fileUrl(fileId)} target="_blank" rel="noopener noreferrer">Open in new tab</a></p>
    </div>
  );
});
