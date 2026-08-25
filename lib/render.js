// Rendering: Markdown -> clean email HTML (outbound),
// and sanitizing sender HTML for display (inbound).

const { marked } = require('marked');
const sanitizeHtml = require('sanitize-html');

marked.setOptions({ gfm: true, breaks: true });

// --- Outbound: Markdown reply -> HTML email ------------------------------

// Inline styles only — email clients ignore <style> blocks. Kept deliberately
// plain so replies read as text, not as a designed newsletter.
const EMAIL_STYLES = {
  p: 'margin:0 0 1em 0;',
  blockquote:
    'margin:0 0 1em 0;padding:2px 0 2px 14px;border-left:3px solid #ccc;color:#555;',
  pre: 'margin:0 0 1em 0;padding:12px 14px;background:#f5f5f4;border-radius:6px;overflow:auto;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;line-height:1.5;',
  code: 'font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:0.92em;background:#f5f5f4;padding:1px 4px;border-radius:4px;',
  h1: 'margin:1.2em 0 0.5em 0;font-size:1.35em;line-height:1.3;',
  h2: 'margin:1.2em 0 0.5em 0;font-size:1.2em;line-height:1.3;',
  h3: 'margin:1.2em 0 0.5em 0;font-size:1.05em;line-height:1.3;',
  ul: 'margin:0 0 1em 0;padding-left:1.4em;',
  ol: 'margin:0 0 1em 0;padding-left:1.4em;',
  li: 'margin:0 0 0.35em 0;',
  a: 'color:#1a6fb5;',
  hr: 'border:none;border-top:1px solid #ddd;margin:1.5em 0;',
  table: 'border-collapse:collapse;margin:0 0 1em 0;',
  th: 'border:1px solid #ccc;padding:6px 10px;text-align:left;background:#f5f5f4;',
  td: 'border:1px solid #ccc;padding:6px 10px;text-align:left;',
};

function markdownToEmailHtml(markdown) {
  const raw = marked.parse(markdown || '');
  const styled = sanitizeHtml(raw, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'h1', 'h2', 'del', 'ins']),
    allowedAttributes: {
      a: ['href', 'title'],
      img: ['src', 'alt', 'title', 'width', 'height'],
      '*': ['style'],
    },
    transformTags: Object.fromEntries(
      Object.entries(EMAIL_STYLES).map(([tag, style]) => [
        tag,
        (tagName, attribs) => ({ tagName, attribs: { ...attribs, style } }),
      ])
    ),
  });
  return (
    '<div style="font-family:Georgia,\'Times New Roman\',serif;font-size:16px;line-height:1.6;color:#222;max-width:640px;">' +
    styled +
    '</div>'
  );
}

// Escape the trailing quoted original when replying.
function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function quotedOriginalHtml(attribution, originalHtml, originalText) {
  const inner = originalHtml || `<pre style="white-space:pre-wrap;font-family:inherit;">${escapeHtml(originalText || '')}</pre>`;
  return (
    `<div style="margin-top:1.5em;color:#666;font-size:13px;">${escapeHtml(attribution)}</div>` +
    `<blockquote style="margin:0.4em 0 0 0;padding-left:14px;border-left:3px solid #ccc;color:#555;">${inner}</blockquote>`
  );
}

function quotedOriginalText(attribution, originalText) {
  const quoted = (originalText || '')
    .split('\n')
    .map((l) => '> ' + l)
    .join('\n');
  return `\n\n${attribution}\n${quoted}`;
}

// --- Inbound: sender HTML -> safe display HTML ---------------------------

const BASE_SANITIZE = {
  allowedTags: [
    'a', 'abbr', 'address', 'b', 'bdi', 'bdo', 'blockquote', 'br', 'caption',
    'center', 'cite', 'code', 'col', 'colgroup', 'dd', 'del', 'details', 'div',
    'dl', 'dt', 'em', 'figcaption', 'figure', 'font', 'h1', 'h2', 'h3', 'h4',
    'h5', 'h6', 'hr', 'i', 'img', 'ins', 'kbd', 'li', 'main', 'mark', 'nav',
    'ol', 'p', 'pre', 'q', 's', 'section', 'small', 'span', 'strike', 'strong',
    'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead',
    'time', 'tr', 'u', 'ul', 'wbr',
  ],
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowedSchemesByTag: { img: ['http', 'https', 'data'] },
};

// "Original" view: keep the sender's look, drop anything active.
function sanitizeOriginal(html, { loadImages }) {
  return sanitizeHtml(html || '', {
    ...BASE_SANITIZE,
    allowedAttributes: {
      a: ['href', 'name', 'target', 'style'],
      img: ['src', 'data-src', 'alt', 'title', 'width', 'height', 'style'],
      td: ['style', 'align', 'valign', 'width', 'height', 'colspan', 'rowspan', 'bgcolor'],
      th: ['style', 'align', 'valign', 'width', 'height', 'colspan', 'rowspan', 'bgcolor'],
      table: ['style', 'align', 'width', 'height', 'cellpadding', 'cellspacing', 'border', 'bgcolor'],
      '*': ['style', 'align', 'width', 'height', 'bgcolor', 'color', 'dir'],
    },
    transformTags: loadImages
      ? {}
      : {
          img: (tagName, attribs) => ({
            tagName: 'img',
            attribs: { ...attribs, 'data-src': attribs.src || '', src: '' },
          }),
        },
  });
}

// "Reader" view: strip all presentation so the UI can re-typeset the email
// in the user's own font, color, and measure.
function sanitizeReader(html, { loadImages }) {
  return sanitizeHtml(html || '', {
    ...BASE_SANITIZE,
    allowedTags: BASE_SANITIZE.allowedTags.filter((t) => t !== 'font' && t !== 'center'),
    allowedAttributes: {
      a: ['href', 'name'],
      img: ['src', 'data-src', 'alt', 'title'],
      td: ['colspan', 'rowspan'],
      th: ['colspan', 'rowspan'],
    },
    transformTags: loadImages
      ? {}
      : {
          img: (tagName, attribs) => ({
            tagName: 'img',
            attribs: { alt: attribs.alt || '', 'data-src': attribs.src || '', src: '' },
          }),
        },
  });
}

module.exports = {
  markdownToEmailHtml,
  quotedOriginalHtml,
  quotedOriginalText,
  sanitizeOriginal,
  sanitizeReader,
  escapeHtml,
};
