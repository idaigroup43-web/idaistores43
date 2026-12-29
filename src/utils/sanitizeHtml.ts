const ALLOWED_TAGS = new Set([
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'mark',
  'p',
  'br',
  'ul',
  'ol',
  'li',
  'span',
  'div',
]);

const ALLOWED_FONT_SIZES = new Set(['12px', '13px', '14px', '15px', '16px', '18px', '20px', 'small', 'medium', 'large', 'x-large']);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Safely sanitizes rich-text HTML descriptions before rendering.
 * Keeps only basic typography, highlight, and list tags — strips all scripts,
 * event handlers, iframes, and unsafe styles/URLs.
 */
export function sanitizeRichHtml(raw?: string): string {
  const input = String(raw || '').trim();
  if (!input) return '';

  // Plain text without HTML tags: preserve line breaks safely
  if (!/<[a-z][\s\S]*>/i.test(input)) {
    return escapeHtml(input).replace(/\n/g, '<br />');
  }

  if (typeof DOMParser === 'undefined') {
    return escapeHtml(input.replace(/<[^>]+>/g, ''));
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${input}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return escapeHtml(node.textContent || '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object' || tag === 'embed') {
      return '';
    }

    const inner = Array.from(el.childNodes).map(walk).join('');
    if (!ALLOWED_TAGS.has(tag)) {
      return inner;
    }

    if (tag === 'br') return '<br />';

    let styleAttr = '';
    const rawStyle = el.getAttribute('style') || '';
    if (rawStyle) {
      const safeDecls: string[] = [];
      const sizeMatch = rawStyle.match(/font-size\s*:\s*([0-9]+px|small|medium|large|x-large)/i);
      if (sizeMatch && ALLOWED_FONT_SIZES.has(sizeMatch[1].toLowerCase())) {
        safeDecls.push(`font-size:${sizeMatch[1].toLowerCase()}`);
      }
      const weightMatch = rawStyle.match(/font-weight\s*:\s*(bold|normal|600|700)/i);
      if (weightMatch) {
        safeDecls.push(`font-weight:${weightMatch[1].toLowerCase()}`);
      }
      const italicMatch = rawStyle.match(/font-style\s*:\s*(italic|normal)/i);
      if (italicMatch) {
        safeDecls.push(`font-style:${italicMatch[1].toLowerCase()}`);
      }
      const decoMatch = rawStyle.match(/text-decoration\s*:\s*(underline|none)/i);
      if (decoMatch) {
        safeDecls.push(`text-decoration:${decoMatch[1].toLowerCase()}`);
      }
      if (safeDecls.length > 0) {
        styleAttr = ` style="${safeDecls.join(';')}"`;
      }
    }

    return `<${tag}${styleAttr}>${inner}</${tag}>`;
  };

  return Array.from(root.childNodes).map(walk).join('');
}

export function stripHtmlToPlain(raw?: string): string {
  const input = String(raw || '');
  if (!input) return '';
  return input
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function toUrlHandle(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

export function isSafeHttpUrl(raw?: string): boolean {
  const s = String(raw || '').trim();
  if (!s) return false;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function toYouTubeEmbedUrl(raw?: string): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace('/', '').trim();
      return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) {
        return `https://www.youtube.com/embed/${v}`;
      }
      const m = u.pathname.match(/\/embed\/([a-zA-Z0-9_-]{6,20})/);
      if (m) return `https://www.youtube.com/embed/${m[1]}`;
      const sMatch = u.pathname.match(/\/shorts\/([a-zA-Z0-9_-]{6,20})/);
      if (sMatch) return `https://www.youtube.com/embed/${sMatch[1]}`;
    }
  } catch {
    return null;
  }
  return null;
}
