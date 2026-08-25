// Build RFC 2822 MIME messages for the Gmail send API.

function encodeHeaderValue(value) {
  // RFC 2047 encoded-word for non-ASCII header values (e.g. subjects with ✒️).
  if (/^[\x20-\x7e]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

function formatAddress({ name, email }) {
  if (!name) return email;
  return `${encodeHeaderValue(name)} <${email}>`;
}

function b64urlEncode(str) {
  return Buffer.from(str, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

// Quoted-printable keeps the raw parts human-readable in the Sent folder.
function qpEncode(text) {
  const bytes = Buffer.from(text.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n'), 'utf8');
  let out = '';
  let lineLen = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    let chunk;
    if (b === 0x0d && bytes[i + 1] === 0x0a) {
      out += '\r\n';
      i++;
      lineLen = 0;
      continue;
    }
    if ((b >= 33 && b <= 126 && b !== 61) || b === 32 || b === 9) {
      chunk = String.fromCharCode(b);
    } else {
      chunk = '=' + b.toString(16).toUpperCase().padStart(2, '0');
    }
    if (lineLen + chunk.length > 74) {
      out += '=\r\n';
      lineLen = 0;
    }
    out += chunk;
    lineLen += chunk.length;
  }
  return out;
}

function buildMime({ to, cc, bcc, subject, inReplyTo, references, text, html }) {
  const boundary = 'stillbox-' + Math.random().toString(36).slice(2);
  const headers = [];
  if (to && to.length) headers.push(`To: ${to.map(formatAddress).join(', ')}`);
  if (cc && cc.length) headers.push(`Cc: ${cc.map(formatAddress).join(', ')}`);
  if (bcc && bcc.length) headers.push(`Bcc: ${bcc.map(formatAddress).join(', ')}`);
  headers.push(`Subject: ${encodeHeaderValue(subject || '')}`);
  if (inReplyTo) headers.push(`In-Reply-To: ${inReplyTo}`);
  if (references) headers.push(`References: ${references}`);
  headers.push('MIME-Version: 1.0');
  headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);

  const body = [
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    qpEncode(text || ''),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    qpEncode(html || ''),
    `--${boundary}--`,
    '',
  ].join('\r\n');

  return b64urlEncode(headers.join('\r\n') + '\r\n\r\n' + body);
}

module.exports = { buildMime };
