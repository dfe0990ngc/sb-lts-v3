import { jsPDF } from 'jspdf';
import {
  CREED,
  POSITION_LABEL,
  SECTIONS,
  itemText,
  letterOf,
  nestedAgendaItems,
  noticeTime,
  ordinal,
  rid,
  weekdayDate,
} from './agendaSections';

const PAGE_W = 8.5;
const PAGE_H = 13; // Philippine Folio / Long Bond (8.5in x 13in)
const MARGIN_L = 0.9;
const MARGIN_R = 0.8;
const MARGIN_T = 0.45;
const FOOTER_RULE_Y = 12.32;
const FOOTER_TEXT_Y = 12.50;
const MAX_Y = 12.12;
const CONTENT_W = PAGE_W - MARGIN_L - MARGIN_R;

// Formal ~1.15 Word-equivalent line heights (in inches for 10pt / 9.8pt body text)
const BODY_SIZE = 10;
const BODY_LH = 0.19; // ~1.15 formal spacing (13.7pt leading for 10pt font)
const ITEM_SIZE = 9.8;
const ITEM_LH = 0.185;

const stripHon = (n = '') => n.replace(/^hon\.?\s*/i, '').trim();
const formatHon = (n = '') => {
  const clean = stripHon(n);
  return clean ? `Hon. ${clean.toUpperCase()}` : '';
};

async function loadImageInfo(src) {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = src;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || 256;
    canvas.height = img.naturalHeight || 256;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return {
      dataUrl: canvas.toDataURL('image/png'),
      ratio: (img.naturalHeight || 1) / (img.naturalWidth || 1),
    };
  } catch {
    return null;
  }
}

function drawHeader(doc, { town, province, logo }) {
  const topY = MARGIN_T;
  const logoW = 0.96;
  const logoH = logo ? logoW * logo.ratio : 0.96;

  if (logo?.dataUrl) {
    doc.addImage(logo.dataUrl, 'PNG', MARGIN_L, topY, logoW, logoH);
  }

  const centerX = PAGE_W / 2 + 0.12;
  doc.setTextColor(27, 46, 75);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.8);
  doc.text('Republic of the Philippines', centerX, topY + 0.16, { align: 'center' });
  doc.text(`Province of ${province}`, centerX, topY + 0.32, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.8);
  doc.setTextColor(20, 54, 98);
  doc.text(`MUNICIPALITY OF ${town.toUpperCase()}`, centerX, topY + 0.49, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.8);
  doc.setTextColor(27, 46, 75);
  doc.text('-oOo-', centerX, topY + 0.65, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(23, 61, 109);
  doc.text('OFFICE OF THE SANGGUNIANG BAYAN', centerX, topY + 0.86, { align: 'center' });

  const ruleY = Math.max(topY + logoH + 0.06, topY + 0.98);
  doc.setDrawColor(29, 78, 137);
  doc.setLineWidth(0.022);
  doc.line(MARGIN_L, ruleY, PAGE_W - MARGIN_R, ruleY);
  doc.setLineWidth(0.008);
  doc.line(MARGIN_L, ruleY + 0.04, PAGE_W - MARGIN_R, ruleY + 0.04);

  doc.setTextColor(27, 38, 49);
  return ruleY + 0.32;
}

function drawRichParagraph(doc, runs, { x, y, maxWidth, lineHeight, fontSize = 10, ensureSpace }) {
  doc.setFontSize(fontSize);
  const tokens = [];
  for (const run of runs) {
    const parts = String(run.text || '').split(/(\s+)/);
    for (const part of parts) {
      if (part) tokens.push({ text: part, bold: !!run.bold, underline: !!run.underline, space: /^\s+$/.test(part) });
    }
  }

  const lines = [];
  let line = [];
  let lineW = 0;

  for (const tok of tokens) {
    doc.setFont('helvetica', tok.bold ? 'bold' : 'normal');
    const w = doc.getTextWidth(tok.text);
    if (tok.space && line.length === 0) continue;
    if (!tok.space && line.length > 0 && lineW + w > maxWidth) {
      while (line.length && line[line.length - 1].space) line.pop();
      lines.push(line);
      line = [{ ...tok, width: w }];
      lineW = w;
    } else {
      line.push({ ...tok, width: w });
      lineW += w;
    }
  }
  while (line.length && line[line.length - 1].space) line.pop();
  if (line.length) lines.push(line);

  let curY = y;
  for (const segs of lines) {
    curY = ensureSpace(lineHeight, curY);
    let curX = x;
    for (const seg of segs) {
      doc.setFont('helvetica', seg.bold ? 'bold' : 'normal');
      const w = seg.width ?? doc.getTextWidth(seg.text);
      doc.text(seg.text, curX, curY);
      if (seg.underline) {
        doc.setDrawColor(27, 38, 49);
        doc.setLineWidth(0.01);
        doc.line(curX, curY + 0.025, curX + w, curY + 0.025);
      }
      curX += w;
    }
    curY += lineHeight;
  }
  return curY;
}

function drawWrappedText(doc, text, { x, y, maxWidth, lineHeight, font = 'helvetica', style = 'normal', fontSize = 10, ensureSpace, firstIndent = 0 }) {
  doc.setFont(font, style);
  doc.setFontSize(fontSize);

  const words = splitLongWords(doc, String(text || '').trim().split(/\s+/).filter(Boolean), Math.max(0.5, maxWidth - firstIndent));
  if (!words.length) return y;

  const lines = [];
  let cur = '';
  let curLimit = Math.max(0.5, maxWidth - firstIndent);

  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (cur && doc.getTextWidth(test) > curLimit) {
      lines.push({ text: cur, indent: lines.length === 0 ? firstIndent : 0 });
      cur = w;
      curLimit = maxWidth;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push({ text: cur, indent: lines.length === 0 ? firstIndent : 0 });

  let curY = y;
  for (const ln of lines) {
    curY = ensureSpace(lineHeight, curY);
    doc.setFont(font, style);
    doc.setFontSize(fontSize);
    doc.text(ln.text, x + ln.indent, curY, { align: 'left' });
    curY += lineHeight;
  }
  return curY;
}

function measureWrappedLines(doc, text, maxWidth, fontSize, firstIndent = 0) {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(fontSize);
  const words = splitLongWords(doc, String(text || '').trim().split(/\s+/).filter(Boolean), Math.max(0.5, maxWidth - firstIndent));
  if (!words.length) return [];
  const lines = [];
  let cur = '';
  let limit = Math.max(0.5, maxWidth - firstIndent);
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (cur && doc.getTextWidth(test) > limit) {
      lines.push({ text: cur, indent: lines.length === 0 ? firstIndent : 0 });
      cur = w;
      limit = maxWidth;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push({ text: cur, indent: lines.length === 0 ? firstIndent : 0 });
  return lines;
}

function splitLongWords(doc, words, maxWidth) {
  return words.flatMap((word) => {
    if (doc.getTextWidth(word) <= maxWidth) return [word];
    const chunks = [];
    let chunk = '';
    for (const character of Array.from(word)) {
      if (chunk && doc.getTextWidth(`${chunk}${character}`) > maxWidth) {
        chunks.push(chunk);
        chunk = character;
      } else {
        chunk += character;
      }
    }
    if (chunk) chunks.push(chunk);
    return chunks;
  });
}

function drawNestedItems(doc, items, { y, x, maxWidth, ensureSpace, level = 0 }) {
  let currentY = y;
  const alphaLabel = (index, upper) => {
    let number = index + 1;
    let label = '';
    while (number > 0) {
      number--;
      label = String.fromCharCode((upper ? 65 : 97) + (number % 26)) + label;
      number = Math.floor(number / 26);
    }
    return `${label}.`;
  };
  for (let start = 0; start < items.length;) {
    const type = items[start].type || '1';
    let end = start + 1;
    while (end < items.length && (items[end].type || '1') === type) end++;
    const group = items.slice(start, end);
    for (let index = 0; index < group.length; index++) {
      const item = group[index];
      const indent = level * 0.22;
      const itemX = x + indent;
      const label = type === '1' ? `${index + 1}.` : alphaLabel(index, type === 'A');
      currentY = ensureSpace(ITEM_LH, currentY);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(ITEM_SIZE);
      doc.text(label, itemX, currentY);
      currentY = drawWrappedText(doc, item.text, {
        x: itemX + 0.22,
        y: currentY,
        maxWidth: maxWidth - indent - 0.22,
        lineHeight: ITEM_LH,
        fontSize: ITEM_SIZE,
        ensureSpace,
      });
      if (item.children?.length) {
        currentY = drawNestedItems(doc, item.children, { y: currentY, x, maxWidth, ensureSpace, level: level + 1 });
      }
      currentY += 0.04;
    }
    start = end;
  }
  return currentY;
}

function drawCreedBox(doc, y, ensureSpace) {
  const boxX = MARGIN_L + 0.3;
  const boxW = CONTENT_W - 0.3;
  const padX = 0.24;
  const padY = 0.18;
  const lineH = 0.185;
  const paraGap = 0.10;
  const textW = boxW - padX * 2;
  const paraBlocks = CREED.map((p) => measureWrappedLines(doc, p, textW, 9.6, 0.28));
  const totalLines = paraBlocks.reduce((acc, b) => acc + b.length, 0);
  const boxH = padY * 2 + 0.24 + totalLines * lineH + (paraBlocks.length - 1) * paraGap;

  y = ensureSpace(boxH + 0.1, y);

  doc.setFillColor(247, 251, 254);
  doc.setDrawColor(90, 155, 196);
  doc.setLineWidth(0.015);
  doc.rect(boxX, y, boxW, boxH, 'FD');

  doc.setTextColor(27, 38, 49);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text("THE COUNCILOR'S CREED", boxX + boxW / 2, y + padY + 0.08, { align: 'center' });

  let cy = y + padY + 0.30;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.6);
  for (const lines of paraBlocks) {
    for (const ln of lines) {
      doc.text(ln.text, boxX + padX + ln.indent, cy);
      cy += lineH;
    }
    cy += paraGap;
  }
  return y + boxH + 0.24;
}

function renderSingleNotice(doc, { ses, town, province, recipient, secretary, items, ms, noticeDateOverride, logo, isFirstNotice }) {
  if (!isFirstNotice) doc.addPage([PAGE_W, PAGE_H], 'portrait');
  const startPage = doc.getNumberOfPages();
  const headerArg = { town, province, logo };

  const newPage = () => {
    doc.addPage([PAGE_W, PAGE_H], 'portrait');
    return drawHeader(doc, headerArg);
  };
  const ensureSpace = (needed, currentY) => {
    if (currentY + needed > MAX_Y) return newPage();
    return currentY;
  };

  let y = drawHeader(doc, headerArg);

  // Title + Notice Number
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17.5);
  doc.setTextColor(27, 38, 49);
  doc.text('NOTICE OF SESSION', PAGE_W / 2, y + 0.02, { align: 'center' });
  y += 0.25;

  const numPrefix = 'Number ';
  const numVal = String(ses.session_no ?? '');
  doc.setFont('times', 'italic');
  doc.setFontSize(10.5);
  const wPrefix = doc.getTextWidth(numPrefix);
  const wVal = doc.getTextWidth(numVal);
  const numStartX = (PAGE_W - (wPrefix + wVal)) / 2;
  doc.text(numPrefix + numVal, numStartX, y);
  doc.setDrawColor(27, 38, 49);
  doc.setLineWidth(0.01);
  doc.line(numStartX + wPrefix, y + 0.025, numStartX + wPrefix + wVal, y + 0.025);
  y += 0.44;

  // Notice Date
  const nDate = noticeDateOverride || (ses.notice_date || new Date().toISOString()).slice(0, 10);
  const formattedDate = new Date(`${nDate}T00:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(BODY_SIZE);
  doc.text(formattedDate, MARGIN_L, y);
  y += 0.28;

  // Addressee
  const posTitle = POSITION_LABEL[recipient?.position] || 'Sangguniang Bayan Member';
  doc.setFont('helvetica', 'bold');
  doc.text(formatHon(recipient?.full_name || 'Sangguniang Bayan Member'), MARGIN_L, y);
  y += BODY_LH;
  doc.setFont('helvetica', 'normal');
  doc.text(posTitle, MARGIN_L, y);
  y += BODY_LH;
  doc.text(`${town}, ${province}`, MARGIN_L, y);
  y += 0.28;

  // Salutation
  const salutation = recipient?.salutation ? `${recipient.salutation}:` : "Ma'am/Sir:";
  doc.setFont('helvetica', 'bold');
  doc.text(salutation, MARGIN_L, y);
  y += 0.26;

  // Opening body paragraph
  const sessionLabel = `${ordinal(ses.session_no)} ${String(ses.type || 'regular').replace(/_/g, ' ').toUpperCase()} SESSION`;
  const sessionDateStr = weekdayDate(ses.date);
  const sessionTimeStr = noticeTime(ses.start_time) || "1:00 o'clock in the afternoon";
  const venueStr = ses.venue || 'SB Session Hall';

  y = drawRichParagraph(doc, [
    { text: 'Please be informed that the ' },
    { text: sessionLabel, bold: true },
    { text: ` of the Sangguniang Bayan of ${town} will be held on ` },
    { text: sessionDateStr, bold: true, underline: true },
    { text: ` at exactly ${sessionTimeStr}`, bold: true },
    { text: ' at the ' },
    { text: venueStr, bold: true },
    { text: '.' },
  ], { x: MARGIN_L, y, maxWidth: CONTENT_W, lineHeight: BODY_LH, fontSize: BODY_SIZE, ensureSpace });

  y += 0.12;
  y = ensureSpace(0.28, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(BODY_SIZE);
  doc.text('The Order of Business is as follows:', MARGIN_L, y);
  y += 0.26;

  // Order of Business
  const by = (k) => items.filter((i) => i.section === k);
  let grp = null;

  for (const x of SECTIONS) {
    const list = by(x.key);

    if (x.group && x.group !== grp) {
      grp = x.group;
      y = ensureSpace(0.45, y);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(BODY_SIZE);
      doc.text(letterOf(x), MARGIN_L, y);
      doc.text(x.group, MARGIN_L + 0.3, y);
      y += 0.24;
    }

    if (x.key === 'second_reading') {
      y = ensureSpace(0.42, y);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(BODY_SIZE);
      doc.text('2. Business for the Day', MARGIN_L + 0.3, y);
      y += 0.22;
    }

    if (x.group) {
      const indent = x.key === 'second_reading' || x.key === 'third_reading' ? 0.58 : 0.3;
      y = ensureSpace(0.24, y);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(BODY_SIZE);
      doc.text(`${x.num} ${x.label}`, MARGIN_L + indent, y);
      y += 0.22;

      if (x.multi && list.length > 0) {
        const subIndent = indent + 0.24;
        for (let idx = 0; idx < list.length; idx++) {
          const item = list[idx];
          const label = `${String.fromCharCode(97 + idx)}.`;
          const txt = itemText(item, ms?.get(rid(item.measure)));
          y = ensureSpace(ITEM_LH, y);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(ITEM_SIZE);
          doc.text(label, MARGIN_L + subIndent, y);
          y = drawWrappedText(doc, txt, {
            x: MARGIN_L + subIndent + 0.24,
            y,
            maxWidth: CONTENT_W - subIndent - 0.24,
            lineHeight: ITEM_LH,
            fontSize: ITEM_SIZE,
            ensureSpace,
          });
          const nested = nestedAgendaItems(item, ms);
          if (nested.length) {
            y = drawNestedItems(doc, nested, {
              y,
              x: MARGIN_L + subIndent + 0.24,
              maxWidth: CONTENT_W - subIndent - 0.24,
              ensureSpace,
            });
          }
          y += 0.08;
        }
        y += 0.04;
      }
    } else {
      const title = x.multi ? x.label : (list[0]?.title || x.label);
      y = ensureSpace(x.multi && list.length ? 0.42 : 0.24, y);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(BODY_SIZE);
      doc.text(letterOf(x), MARGIN_L, y);
      y = drawWrappedText(doc, title, {
        x: MARGIN_L + 0.3,
        y,
        maxWidth: CONTENT_W - 0.3,
        lineHeight: BODY_LH,
        style: 'bold',
        fontSize: BODY_SIZE,
        ensureSpace,
      });
      y += 0.06;

      if (!x.multi && list[0]) {
        const nested = nestedAgendaItems(list[0], ms);
        if (nested.length) {
          y = drawNestedItems(doc, nested, {
            y,
            x: MARGIN_L + 0.46,
            maxWidth: CONTENT_W - 0.46,
            ensureSpace,
          });
        }
      }

      if (x.key === 'councilors_creed') {
        y = drawCreedBox(doc, y + 0.04, ensureSpace);
      }

      if (x.multi && list.length > 0) {
        y += 0.02;
        for (let idx = 0; idx < list.length; idx++) {
          const item = list[idx];
          const numTxt = `${idx + 1}.`;
          const txt = itemText(item, ms?.get(rid(item.measure)));
          y = ensureSpace(ITEM_LH, y);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(ITEM_SIZE);
          doc.text(numTxt, MARGIN_L + 0.46, y);
          y = drawWrappedText(doc, txt, {
            x: MARGIN_L + 0.7,
            y,
            maxWidth: CONTENT_W - 0.7,
            lineHeight: ITEM_LH,
            fontSize: ITEM_SIZE,
            ensureSpace,
          });
          const nested = nestedAgendaItems(item, ms);
          if (nested.length) {
            y = drawNestedItems(doc, nested, {
              y,
              x: MARGIN_L + 0.7,
              maxWidth: CONTENT_W - 0.7,
              ensureSpace,
            });
          }
          y += 0.09;
        }
        y += 0.04;
      }
    }
  }

  // Closing + Signature kept together
  y += 0.16;
  y = ensureSpace(1.38, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(BODY_SIZE);
  doc.text("Your honor's presence is highly enjoined.", MARGIN_L, y);
  y += 0.5;
  doc.text('Very truly yours,', MARGIN_L, y);
  y += 0.58;

  doc.setFont('helvetica', 'bold');
  doc.text((secretary?.full_name || 'Secretary to the Sanggunian').toUpperCase(), MARGIN_L, y);
  y += BODY_LH;
  doc.setFont('helvetica', 'normal');
  doc.text('Secretary to the Sanggunian', MARGIN_L, y);

  // Stamp per-page footer with page number on EVERY page of this recipient's notice
  const endPage = doc.getNumberOfPages();
  const totalPages = endPage - startPage + 1;
  const recipientName = recipient?.full_name || 'Member Copy';

  for (let p = startPage; p <= endPage; p++) {
    doc.setPage(p);
    doc.setDrawColor(213, 222, 230);
    doc.setLineWidth(0.008);
    doc.line(MARGIN_L, FOOTER_RULE_Y, PAGE_W - MARGIN_R, FOOTER_RULE_Y);

    doc.setFont('times', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(79, 93, 107);
    doc.text(`Session No. ${ses.session_no} · ${recipientName}`, MARGIN_L, FOOTER_TEXT_Y);

    doc.setFontSize(9);
    doc.setTextColor(27, 38, 49);
    doc.text(`Notice of Session | Page ${p - startPage + 1} of ${totalPages}`, PAGE_W - MARGIN_R, FOOTER_TEXT_Y, { align: 'right' });
  }
}

export async function generateNoticePdf({ ses, town, province, recipients, secretary, items, ms, noticeDateOverride }) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'in', format: [PAGE_W, PAGE_H], compress: true });
  const logo = await loadImageInfo('/assets/aistudio/SB_LOGO_WITH_BANNER_e358e633.png');

  recipients.forEach((recipient, idx) => {
    renderSingleNotice(doc, {
      ses,
      town,
      province,
      recipient,
      secretary,
      items,
      ms,
      noticeDateOverride,
      logo,
      isFirstNotice: idx === 0,
    });
  });

  const slug = recipients.length === 1
    ? String(recipients[0]?.full_name || 'member').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    : 'all-members';
  const filename = `notice-of-session-${ses.session_no}-${slug}.pdf`;
  return { doc, filename };
}
