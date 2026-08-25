// Turn a raw Gmail API message payload into something the UI can use.

function b64urlDecode(data) {
  if (!data) return '';
  return Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

function headerMap(headers) {
  const map = {};
  for (const h of headers || []) map[h.name.toLowerCase()] = h.value;
  return map;
}

// Depth-first walk of the MIME tree collecting bodies and attachments.
function walkParts(part, out) {
  if (!part) return;
  const mime = part.mimeType || '';
  const filename = part.filename || '';
  if (filename && part.body && part.body.attachmentId) {
    out.attachments.push({
      filename,
      mimeType: mime,
      attachmentId: part.body.attachmentId,
      size: part.body.size || 0,
      partId: part.partId,
    });
  } else if (mime === 'text/html' && part.body && part.body.data && !out.html) {
    out.html = b64urlDecode(part.body.data);
  } else if (mime === 'text/plain' && part.body && part.body.data && !out.text) {
    out.text = b64urlDecode(part.body.data);
  }
  for (const child of part.parts || []) walkParts(child, out);
}

function parseAddressList(value) {
  if (!value) return [];
  // Split on commas that are not inside quotes or angle brackets.
  const parts = [];
  let cur = '', depth = 0, quoted = false;
  for (const ch of value) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === '<') depth++;
    if (!quoted && ch === '>') depth = Math.max(0, depth - 1);
    if (ch === ',' && !quoted && depth === 0) {
      parts.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts.map((p) => {
    const m = p.match(/^\s*(?:"?([^"]*)"?\s*)?<([^>]+)>\s*$/);
    if (m) return { name: (m[1] || '').trim(), email: m[2].trim() };
    return { name: '', email: p.trim() };
  });
}

function parseMessage(msg) {
  const h = headerMap(msg.payload && msg.payload.headers);
  const out = { html: '', text: '', attachments: [] };
  walkParts(msg.payload, out);
  return {
    id: msg.id,
    threadId: msg.threadId,
    labelIds: msg.labelIds || [],
    snippet: msg.snippet || '',
    internalDate: Number(msg.internalDate || 0),
    subject: h.subject || '(no subject)',
    from: parseAddressList(h.from)[0] || { name: '', email: '' },
    to: parseAddressList(h.to),
    cc: parseAddressList(h.cc),
    replyTo: parseAddressList(h['reply-to']),
    date: h.date || '',
    messageIdHeader: h['message-id'] || '',
    references: h.references || '',
    html: out.html,
    text: out.text,
    attachments: out.attachments,
  };
}

module.exports = { parseMessage, parseAddressList };
