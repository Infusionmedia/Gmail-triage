// Stillbox — a calm, self-hosted front door to Gmail.
// Run `npm start`, open http://localhost:8787, authorize once, never open Gmail again.

const express = require('express');
const path = require('path');
const {
  makeOAuthClient,
  loadClientConfig,
  hasToken,
  authUrl,
  exchangeCode,
  gmailFor,
} = require('./lib/gmail');
const { parseMessage, parseAddressList } = require('./lib/parse');
const { buildMime } = require('./lib/mime');
const {
  markdownToEmailHtml,
  quotedOriginalHtml,
  quotedOriginalText,
  sanitizeOriginal,
  sanitizeReader,
} = require('./lib/render');
const settingsStore = require('./lib/settings');

const PORT = Number(process.env.PORT || 8787);
const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/vendor/marked', express.static(path.join(__dirname, 'node_modules', 'marked')));

let oauth = makeOAuthClient(PORT);

function requireAuth(req, res, next) {
  if (!oauth) {
    return res.status(503).json({ error: 'no_credentials', message: 'Add data/credentials.json (see README) and restart.' });
  }
  if (!hasToken()) {
    return res.status(401).json({ error: 'not_authorized', authUrl: authUrl(oauth) });
  }
  req.gmail = gmailFor(oauth);
  next();
}

// ---- Auth ----------------------------------------------------------------

app.get('/api/status', (req, res) => {
  oauth = oauth || makeOAuthClient(PORT);
  res.json({
    hasCredentials: Boolean(loadClientConfig(PORT)),
    authorized: Boolean(oauth) && hasToken(),
    authUrl: oauth && !hasToken() ? authUrl(oauth) : null,
  });
});

app.get('/oauth2callback', async (req, res) => {
  try {
    await exchangeCode(oauth, req.query.code);
    res.redirect('/');
  } catch (err) {
    res.status(500).send('Authorization failed: ' + err.message);
  }
});

// ---- Settings ------------------------------------------------------------

app.get('/api/settings', (req, res) => res.json(settingsStore.load()));
app.post('/api/settings', (req, res) => res.json(settingsStore.save(req.body || {})));

// ---- Profile & labels ----------------------------------------------------

app.get('/api/me', requireAuth, async (req, res, next) => {
  try {
    const { data } = await req.gmail.users.getProfile({ userId: 'me' });
    res.json({ email: data.emailAddress });
  } catch (err) { next(err); }
});

app.get('/api/labels', requireAuth, async (req, res, next) => {
  try {
    const { data } = await req.gmail.users.labels.list({ userId: 'me' });
    res.json({ labels: data.labels || [] });
  } catch (err) { next(err); }
});

app.get('/api/labels/:id', requireAuth, async (req, res, next) => {
  try {
    const { data } = await req.gmail.users.labels.get({ userId: 'me', id: req.params.id });
    res.json(data);
  } catch (err) { next(err); }
});

// ---- Threads -------------------------------------------------------------

app.get('/api/threads', requireAuth, async (req, res, next) => {
  try {
    const { q, labelId, pageToken } = req.query;
    const params = {
      userId: 'me',
      maxResults: 25,
      q: q || undefined,
      labelIds: labelId ? [labelId] : undefined,
      pageToken: pageToken || undefined,
    };
    const { data } = await req.gmail.users.threads.list(params);
    const ids = (data.threads || []).map((t) => t.id);
    // Metadata-only fetch per thread keeps the list snappy.
    const threads = await Promise.all(
      ids.map(async (id) => {
        const { data: t } = await req.gmail.users.threads.get({
          userId: 'me',
          id,
          format: 'metadata',
          metadataHeaders: ['From', 'To', 'Subject', 'Date'],
        });
        const msgs = t.messages || [];
        const last = msgs[msgs.length - 1];
        const first = msgs[0];
        const h = {};
        for (const hd of (last.payload && last.payload.headers) || []) h[hd.name.toLowerCase()] = hd.value;
        const hFirst = {};
        for (const hd of (first.payload && first.payload.headers) || []) hFirst[hd.name.toLowerCase()] = hd.value;
        const labelIds = new Set();
        for (const m of msgs) for (const l of m.labelIds || []) labelIds.add(l);
        return {
          id: t.id,
          subject: hFirst.subject || h.subject || '(no subject)',
          from: parseAddressList(h.from)[0] || { name: '', email: '' },
          date: Number(last.internalDate || 0),
          snippet: last.snippet || '',
          messageCount: msgs.length,
          unread: labelIds.has('UNREAD'),
          starred: labelIds.has('STARRED'),
          labelIds: [...labelIds],
        };
      })
    );
    res.json({ threads, nextPageToken: data.nextPageToken || null });
  } catch (err) { next(err); }
});

app.get('/api/threads/:id', requireAuth, async (req, res, next) => {
  try {
    const settings = settingsStore.load();
    const loadImages = req.query.images === '1' || settings.behavior.loadImages;
    const { data } = await req.gmail.users.threads.get({
      userId: 'me',
      id: req.params.id,
      format: 'full',
    });
    const messages = (data.messages || []).map((m) => {
      const p = parseMessage(m);
      return {
        ...p,
        htmlOriginal: p.html ? sanitizeOriginal(p.html, { loadImages }) : '',
        htmlReader: p.html ? sanitizeReader(p.html, { loadImages }) : '',
        html: undefined, // don't ship the unsanitized body to the client
      };
    });
    if (settings.behavior.markReadOnOpen) {
      const unreadIds = (data.messages || [])
        .filter((m) => (m.labelIds || []).includes('UNREAD'))
        .map((m) => m.id);
      if (unreadIds.length) {
        req.gmail.users.threads
          .modify({ userId: 'me', id: req.params.id, requestBody: { removeLabelIds: ['UNREAD'] } })
          .catch(() => {});
      }
    }
    res.json({ id: data.id, messages });
  } catch (err) { next(err); }
});

app.post('/api/threads/:id/modify', requireAuth, async (req, res, next) => {
  try {
    const { addLabelIds = [], removeLabelIds = [] } = req.body || {};
    const { data } = await req.gmail.users.threads.modify({
      userId: 'me',
      id: req.params.id,
      requestBody: { addLabelIds, removeLabelIds },
    });
    res.json({ id: data.id, ok: true });
  } catch (err) { next(err); }
});

app.post('/api/threads/:id/trash', requireAuth, async (req, res, next) => {
  try {
    await req.gmail.users.threads.trash({ userId: 'me', id: req.params.id });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// ---- Sending -------------------------------------------------------------

// Reply to a thread. Body: { messageId, markdown, replyAll, includeQuote }
app.post('/api/threads/:id/reply', requireAuth, async (req, res, next) => {
  try {
    const { messageId, markdown, replyAll = false, includeQuote = true } = req.body || {};
    if (!markdown || !markdown.trim()) return res.status(400).json({ error: 'empty_body' });

    const { data: profile } = await req.gmail.users.getProfile({ userId: 'me' });
    const myEmail = (profile.emailAddress || '').toLowerCase();

    const { data: msg } = await req.gmail.users.messages.get({
      userId: 'me',
      id: messageId,
      format: 'full',
    });
    const original = parseMessage(msg);

    // Recipients: reply to sender (or Reply-To); reply-all adds the rest minus me.
    const sender = original.replyTo.length ? original.replyTo : [original.from];
    let to = sender;
    let cc = [];
    if (replyAll) {
      const seen = new Set(sender.map((a) => a.email.toLowerCase()).concat([myEmail]));
      const extra = [...original.to, ...original.cc].filter((a) => {
        const e = a.email.toLowerCase();
        if (seen.has(e)) return false;
        seen.add(e);
        return true;
      });
      cc = extra;
    }
    // If I'm replying to my own sent message, keep the original recipients.
    if (sender.length === 1 && sender[0].email.toLowerCase() === myEmail) {
      to = original.to;
    }

    const subject = /^re:/i.test(original.subject) ? original.subject : `Re: ${original.subject}`;
    const attribution = `On ${original.date}, ${original.from.name || original.from.email} wrote:`;

    let html = markdownToEmailHtml(markdown);
    let text = markdown;
    if (includeQuote) {
      html += quotedOriginalHtml(attribution, original.htmlOriginal || '', original.text);
      text += quotedOriginalText(attribution, original.text || original.snippet);
    }

    const references = [original.references, original.messageIdHeader].filter(Boolean).join(' ');
    const raw = buildMime({
      to,
      cc,
      subject,
      inReplyTo: original.messageIdHeader,
      references,
      text,
      html,
    });

    const { data: sent } = await req.gmail.users.messages.send({
      userId: 'me',
      requestBody: { raw, threadId: original.threadId },
    });
    res.json({ ok: true, id: sent.id });
  } catch (err) { next(err); }
});

// New message. Body: { to, cc, bcc, subject, markdown }
app.post('/api/send', requireAuth, async (req, res, next) => {
  try {
    const { to, cc, bcc, subject, markdown } = req.body || {};
    if (!to || !String(to).trim()) return res.status(400).json({ error: 'missing_to' });
    if (!markdown || !markdown.trim()) return res.status(400).json({ error: 'empty_body' });
    const raw = buildMime({
      to: parseAddressList(to),
      cc: parseAddressList(cc || ''),
      bcc: parseAddressList(bcc || ''),
      subject: subject || '',
      text: markdown,
      html: markdownToEmailHtml(markdown),
    });
    const { data: sent } = await req.gmail.users.messages.send({
      userId: 'me',
      requestBody: { raw },
    });
    res.json({ ok: true, id: sent.id });
  } catch (err) { next(err); }
});

// Markdown preview (same renderer used for the outgoing mail).
app.post('/api/preview', (req, res) => {
  res.json({ html: markdownToEmailHtml((req.body && req.body.markdown) || '') });
});

// ---- Image proxy ---------------------------------------------------------
// Real images in emails are rewritten to load through here, so the browser
// never contacts the sender's servers directly: no cookies, no referrer,
// a generic user-agent, and each redirect hop is re-validated.

function isPrivateHost(hostname) {
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h === '::1' || h === '') return true;
  const m = h.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
  if (!m) return false;
  const a = Number(m[1]), b = Number(m[2]);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

app.get('/api/image-proxy', async (req, res) => {
  let url;
  try {
    url = new URL(String(req.query.url || ''));
  } catch {
    return res.status(400).end();
  }
  try {
    let upstream;
    for (let hop = 0; hop < 5; hop++) {
      if (!/^https?:$/.test(url.protocol) || isPrivateHost(url.hostname)) {
        return res.status(400).end();
      }
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      upstream = await fetch(url, {
        signal: ctrl.signal,
        redirect: 'manual',
        headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'image/*,*/*;q=0.8' },
      });
      clearTimeout(timer);
      if (upstream.status >= 300 && upstream.status < 400 && upstream.headers.get('location')) {
        url = new URL(upstream.headers.get('location'), url);
        continue;
      }
      break;
    }
    if (!upstream.ok) return res.status(502).end();
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length > 15 * 1024 * 1024) return res.status(413).end();
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buf);
  } catch {
    res.status(502).end();
  }
});

// Attachments passthrough.
app.get('/api/messages/:mid/attachments/:aid', requireAuth, async (req, res, next) => {
  try {
    const { data } = await req.gmail.users.messages.attachments.get({
      userId: 'me',
      messageId: req.params.mid,
      id: req.params.aid,
    });
    const buf = Buffer.from(data.data.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    const filename = req.query.name || 'attachment';
    res.setHeader('Content-Disposition', `attachment; filename="${filename.replace(/"/g, '')}"`);
    res.setHeader('Content-Type', req.query.type || 'application/octet-stream');
    res.send(buf);
  } catch (err) { next(err); }
});

// ---- Errors --------------------------------------------------------------

app.use((err, req, res, next) => {
  const status = err.code === 401 ? 401 : 500;
  console.error(err.message);
  res.status(status).json({ error: 'gmail_error', message: err.message });
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`\n  Stillbox is running → http://localhost:${PORT}\n`);
  if (!loadClientConfig(PORT)) {
    console.log('  No Google credentials found yet — see README.md for the one-time setup.\n');
  }
});
