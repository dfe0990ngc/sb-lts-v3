// Multi-keyword AND full-text search utilities for both Directus 11 REST filters and offline mock filtering.

export function tokenizeSearch(query = '') {
  const tokens = [];
  const re = /"([^"]+)"|(\S+)/g;
  let m;
  while ((m = re.exec(String(query || '').trim())) !== null) {
    const t = (m[1] || m[2] || '').trim().toLowerCase();
    if (t && !tokens.includes(t)) tokens.push(t);
  }
  return tokens;
}

function nestedIcontains(path, token) {
  const parts = path.split('.');
  let node = { _icontains: token };
  for (let i = parts.length - 1; i >= 0; i--) {
    node = { [parts[i]]: node };
  }
  return node;
}

// Converts a multi-word query into a Directus 11 `_and` filter where EVERY keyword must match at least one indexed field.
export function buildDirectusSearchFilter(query, fields = [], baseFilter) {
  const tokens = tokenizeSearch(query);
  const parts = [];
  if (baseFilter && Object.keys(baseFilter).length) parts.push(baseFilter);
  if (tokens.length && fields.length) {
    for (const token of tokens) {
      parts.push({ _or: fields.map((f) => nestedIcontains(f, token)) });
    }
  }
  if (!parts.length) return undefined;
  if (parts.length === 1) return parts[0];
  return { _and: parts };
}

export function flattenText(val, depth = 3) {
  if (val == null || depth < 0) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (Array.isArray(val)) return val.map((x) => flattenText(x, depth - 1)).join(' ');
  if (typeof val === 'object') return Object.values(val).map((x) => flattenText(x, depth - 1)).join(' ');
  return '';
}

export function matchesAllKeywords(record, query, extraText = '') {
  const tokens = tokenizeSearch(query);
  if (!tokens.length) return true;
  const corpus = `${flattenText(record)} ${extraText}`.toLowerCase();
  return tokens.every((t) => corpus.includes(t));
}

export function searchSnippet(text = '', query = '', maxLen = 180) {
  const src = String(text || '').replace(/\s+/g, ' ').trim();
  if (!src) return '';
  const tokens = tokenizeSearch(query);
  const lower = src.toLowerCase();
  const hit = tokens.map((t) => lower.indexOf(t)).filter((i) => i >= 0).sort((a, b) => a - b)[0];
  if (hit == null || src.length <= maxLen) return src.slice(0, maxLen) + (src.length > maxLen ? '…' : '');
  const start = Math.max(0, hit - 45);
  const end = Math.min(src.length, start + maxLen);
  return `${start > 0 ? '…' : ''}${src.slice(start, end)}${end < src.length ? '…' : ''}`;
}
