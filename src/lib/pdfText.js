// Client-side text extraction for search. Scanned PDFs return null (run OCR, e.g. your Paperless pipeline, and fill extracted_text).
export async function pdfText(file, maxPages = 300) {
  try {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    let out = '';
    for (let i = 1; i <= Math.min(pdf.numPages, maxPages) && out.length < 500000; i++) out += (await (await pdf.getPage(i)).getTextContent()).items.map((x) => x.str).join(' ') + '\n';
    return out.trim() || null;
  } catch { return null; }
}
