/* Stillbox frontend. No framework, no build step — just the work. */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const state = {
  settings: null,
  labels: [],
  queues: [], // [{labelId, name, icon, count}]
  currentQueue: null, // {labelId, name} or {q} for search
  threads: [],
  nextPageToken: null,
  selected: 0,
  thread: null, // full thread currently open
  threadMeta: null, // list-item metadata for the open thread
  viewMode: 'reader', // reader | original
  doneThisSession: 0,
  composer: { mode: null, messageId: null }, // mode: reply | replyAll | new
};

const PRESETS = {
  paper: { bg: '#f7f4ee', surface: '#fffdf9', surface2: '#f1ede4', ink: '#2b2620', muted: '#8b8377', line: 'rgba(0,0,0,0.08)' },
  night: { bg: '#191817', surface: '#211f1e', surface2: '#2a2827', ink: '#e8e4dd', muted: '#8f8a82', line: 'rgba(255,255,255,0.09)' },
  mist:  { bg: '#f0f2f4', surface: '#fbfcfd', surface2: '#e7eaee', ink: '#26292e', muted: '#7d838c', line: 'rgba(0,0,0,0.08)' },
};

// ---------------------------------------------------------------- utilities

async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const err = new Error(body.message || res.statusText);
    err.payload = body;
    err.status = res.status;
    throw err;
  }
  return res.json();
}

function toast(msg, ms = 2200) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), ms);
}

function fmtDate(ts) {
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  if (d.getFullYear() === now.getFullYear()) {
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
  return d.toLocaleDateString([], { year: '2-digit', month: 'short', day: 'numeric' });
}

function esc(s) {
  const div = document.createElement('div');
  div.textContent = s == null ? '' : String(s);
  return div.innerHTML;
}

// ---------------------------------------------------------------- theming

function applySettings() {
  const s = state.settings;
  const root = document.documentElement.style;
  const preset = PRESETS[s.theme.preset] || null;
  const c = preset || s.theme.custom;
  root.setProperty('--bg', c.bg);
  root.setProperty('--surface', c.surface);
  root.setProperty('--surface-2', c.surface2 || c.surface);
  root.setProperty('--ink', c.ink);
  root.setProperty('--muted', c.muted);
  root.setProperty('--line', c.line || 'rgba(128,128,128,0.15)');
  root.setProperty('--accent', s.theme.accent);
  root.setProperty('--font-ui', s.fonts.ui);
  root.setProperty('--font-reading', s.fonts.reading);
  root.setProperty('--font-mono', s.fonts.mono);
  root.setProperty('--size', s.fonts.size + 'px');
  root.setProperty('--measure', s.layout.measure + 'ch');
  document.body.classList.toggle('compact', s.layout.density === 'compact');
  const families = (s.fonts.googleFonts || [])
    .map((f) => 'family=' + encodeURIComponent(f).replace(/%3A/g, ':').replace(/%40/g, '@').replace(/%2C/g, ','))
    .join('&');
  $('#google-fonts').href = families
    ? `https://fonts.googleapis.com/css2?${families}&display=swap`
    : '';
  state.viewMode = s.behavior.readerMode ? 'reader' : 'original';
}

async function saveSettings(patch) {
  state.settings = await api('/api/settings', { method: 'POST', body: patch });
  applySettings();
}

// ---------------------------------------------------------------- auth flow

async function boot() {
  const status = await api('/api/status');
  if (!status.hasCredentials || !status.authorized) {
    $('#auth-screen').classList.remove('hidden');
    const el = $('#auth-content');
    if (!status.hasCredentials) {
      el.innerHTML = `
        <p>One-time setup — Stillbox needs its own key to Google:</p>
        <ol>
          <li>Create an OAuth client in Google Cloud (see <code>README.md</code>)</li>
          <li>Save it as <code>data/credentials.json</code></li>
          <li>Restart <code>npm start</code> and refresh this page</li>
        </ol>`;
    } else {
      el.innerHTML = `<a class="primary" href="${status.authUrl}">Connect Gmail</a>
        <p style="margin-top:14px;color:var(--muted);font-size:13px">You'll authorize once; the token is stored locally.</p>`;
    }
    return;
  }
  $('#auth-screen').classList.add('hidden');
  $('#app').classList.remove('hidden');

  state.settings = await api('/api/settings');
  applySettings();

  const { labels } = await api('/api/labels');
  state.labels = labels;
  resolveQueues();
  renderQueues();
  selectQueue(state.queues[0] || { labelId: 'INBOX', name: 'Inbox', icon: '▤' });
  if (state.settings.layout.showCounts) refreshCounts();
}

function resolveQueues() {
  const byName = new Map(state.labels.map((l) => [l.name, l]));
  const queues = [];
  for (const q of state.settings.queues) {
    const label = byName.get(q.name);
    if (label) queues.push({ labelId: label.id || label.labelId, name: q.name, icon: q.icon || '●' });
  }
  // Always offer the raw inbox + starred as fallback queues at the end.
  queues.push({ labelId: 'INBOX', name: 'Everything else', icon: '▤' });
  queues.push({ labelId: 'STARRED', name: 'Starred', icon: '★' });
  state.queues = queues;
}

// ---------------------------------------------------------------- queues UI

function renderQueues() {
  const wrap = $('#queues');
  wrap.innerHTML = '';
  state.queues.forEach((q, i) => {
    const btn = document.createElement('button');
    btn.className = 'queue' + (state.currentQueue && state.currentQueue.labelId === q.labelId ? ' active' : '');
    btn.innerHTML = `<span class="q-icon">${esc(q.icon)}</span><span class="q-name">${esc(displayName(q.name))}</span>` +
      (state.settings.layout.showCounts && q.count ? `<span class="q-count">${q.count}</span>` : '');
    btn.title = `${q.name}${i < 9 ? `  (${i + 1})` : ''}`;
    btn.onclick = () => selectQueue(q);
    wrap.appendChild(btn);
  });
}

function displayName(name) {
  // Trim emoji/number prefixes that would fight the sidebar's own icons.
  return name.replace(/^[#✒️✅⏰\s]+/u, '').replace(/^\d+\.\s*/, '') || name;
}

async function refreshCounts() {
  for (const q of state.queues) {
    try {
      const data = await api(`/api/labels/${q.labelId}`);
      q.count = data.threadsUnread || 0;
    } catch { /* ignore */ }
  }
  renderQueues();
}

async function selectQueue(q) {
  state.currentQueue = q;
  state.doneThisSession = 0;
  $('#queue-title').textContent = displayName(q.name);
  renderQueues();
  showList();
  await loadThreads();
}

// ---------------------------------------------------------------- list view

async function loadThreads(append = false) {
  const q = state.currentQueue;
  const params = new URLSearchParams();
  if (q.q) params.set('q', q.q);
  else params.set('labelId', q.labelId);
  if (append && state.nextPageToken) params.set('pageToken', state.nextPageToken);
  $('#thread-list').classList.add('loading');
  try {
    const data = await api('/api/threads?' + params);
    state.threads = append ? state.threads.concat(data.threads) : data.threads;
    state.nextPageToken = data.nextPageToken;
    if (!append) state.selected = 0;
    renderList();
  } catch (err) {
    if (err.status === 401) return boot();
    toast('Could not load: ' + err.message);
  } finally {
    $('#thread-list').classList.remove('loading');
  }
}

function renderList() {
  const wrap = $('#thread-list');
  wrap.innerHTML = '';
  if (!state.threads.length) {
    wrap.innerHTML = `<div class="empty-state"><span class="big">☁</span>Nothing here. Nice.</div>`;
    $('#list-footer').innerHTML = '';
    updateProgress();
    return;
  }
  state.threads.forEach((t, i) => {
    const el = document.createElement('div');
    el.className = 'thread-item' + (t.unread ? ' unread' : '') + (i === state.selected ? ' selected' : '');
    el.innerHTML = `
      <span class="t-from">${t.starred ? '<span class="t-star">★</span>' : ''}${esc(t.from.name || t.from.email)}</span>
      <span class="t-main"><span class="t-subject">${esc(t.subject)}</span><span class="t-snippet">${esc(t.snippet)}</span></span>
      <span class="t-date">${fmtDate(t.date)}</span>`;
    el.onclick = () => { state.selected = i; openThread(t); };
    wrap.appendChild(el);
  });
  const foot = $('#list-footer');
  foot.innerHTML = '';
  if (state.nextPageToken) {
    const more = document.createElement('button');
    more.className = 'ghost';
    more.textContent = 'More…';
    more.onclick = () => loadThreads(true);
    foot.appendChild(more);
  }
  updateProgress();
}

function updateProgress() {
  const n = state.threads.length;
  const done = state.doneThisSession;
  $('#queue-progress').textContent =
    done > 0 ? `${done} cleared · ${n} left` : n ? `${n} here` : '';
}

function moveSelection(delta) {
  if (!state.threads.length) return;
  state.selected = Math.max(0, Math.min(state.threads.length - 1, state.selected + delta));
  renderList();
  const el = $$('.thread-item')[state.selected];
  if (el) el.scrollIntoView({ block: 'nearest' });
}

// ---------------------------------------------------------------- thread view

function showList() {
  $('#thread-view').classList.add('hidden');
  $('#list-view').classList.remove('hidden');
  state.thread = null;
  state.threadMeta = null;
}

async function openThread(meta, { images = false } = {}) {
  try {
    const data = await api(`/api/threads/${meta.id}` + (images ? '?images=1' : ''));
    state.thread = data;
    state.threadMeta = meta;
    meta.unread = false;
    $('#list-view').classList.add('hidden');
    $('#thread-view').classList.remove('hidden');
    $('#thread-subject').textContent = meta.subject;
    updateStarButton();
    renderMessages();
  } catch (err) {
    toast('Could not open: ' + err.message);
  }
}

function renderMessages() {
  const wrap = $('#messages');
  wrap.innerHTML = '';
  const msgs = state.thread.messages;
  const reader = state.viewMode === 'reader';
  $('#btn-view-toggle').textContent = reader ? 'Original' : 'Reader';

  msgs.forEach((m, i) => {
    const el = document.createElement('div');
    const isLast = i === msgs.length - 1;
    el.className = 'message' + (!isLast && msgs.length > 2 ? ' collapsed' : '');
    const body = reader || !m.htmlOriginal
      ? readerBody(m)
      : `<iframe class="msg-original-frame" sandbox="allow-popups allow-popups-to-escape-sandbox" data-idx="${i}"></iframe>`;
    const blockedImgs = (m.htmlReader || m.htmlOriginal || '').includes('data-src=');
    el.innerHTML = `
      <div class="msg-head">
        <span class="msg-from">${esc(m.from.name || m.from.email)}</span>
        <span class="msg-from-email">${esc(m.from.email)}</span>
        <span class="msg-date">${fmtDate(m.internalDate)}</span>
      </div>
      <div class="msg-meta-line">to ${esc(m.to.map((a) => a.name || a.email).join(', ') || 'me')}${m.cc.length ? ' · cc ' + esc(m.cc.map((a) => a.name || a.email).join(', ')) : ''}</div>
      <div class="msg-body">
        ${blockedImgs ? `<div class="images-note">Images off until you ask · tracking pixels always removed<button data-load-images>Show images</button></div>` : ''}
        ${body}
      </div>
      ${m.attachments.length ? `<div class="attachments">${m.attachments.map((a) =>
        `<a class="attachment" href="/api/messages/${m.id}/attachments/${encodeURIComponent(a.attachmentId)}?name=${encodeURIComponent(a.filename)}&type=${encodeURIComponent(a.mimeType)}">⎘ ${esc(a.filename)}</a>`).join('')}</div>` : ''}
    `;
    el.querySelector('.msg-head').onclick = () => el.classList.toggle('collapsed');
    const loadBtn = el.querySelector('[data-load-images]');
    if (loadBtn) loadBtn.onclick = (e) => { e.stopPropagation(); openThread(state.threadMeta, { images: true }); };
    wrap.appendChild(el);

    const frame = el.querySelector('iframe');
    if (frame) {
      frame.srcdoc = `<!doctype html><meta charset="utf-8"><base target="_blank">
        <style>body{font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#222;margin:16px;background:#fff}img[data-src]{display:none}</style>
        ${m.htmlOriginal}`;
      frame.onload = () => {
        try {
          frame.style.height = Math.min(frame.contentDocument.body.scrollHeight + 40, 1600) + 'px';
        } catch { frame.style.height = '600px'; }
      };
    }
  });
  wrap.scrollTop = wrap.scrollHeight;
}

function readerBody(m) {
  if (m.htmlReader) return `<div class="email-render">${m.htmlReader}</div>`;
  return `<div class="email-render"><pre style="white-space:pre-wrap;font-family:inherit;background:none;padding:0">${esc(m.text || m.snippet)}</pre></div>`;
}

function updateStarButton() {
  $('#btn-star').textContent = state.threadMeta && state.threadMeta.starred ? '★' : '☆';
}

// ---------------------------------------------------------------- actions

async function archiveCurrent() {
  const meta = state.threadMeta || state.threads[state.selected];
  if (!meta) return;
  const removeIds = ['INBOX'];
  if (state.currentQueue && !['INBOX', 'STARRED'].includes(state.currentQueue.labelId) && !state.currentQueue.q) {
    removeIds.push(state.currentQueue.labelId);
  }
  try {
    await api(`/api/threads/${meta.id}/modify`, { method: 'POST', body: { removeLabelIds: removeIds } });
  } catch (err) {
    return toast('Archive failed: ' + err.message);
  }
  const idx = state.threads.indexOf(meta);
  if (idx >= 0) state.threads.splice(idx, 1);
  state.doneThisSession++;
  state.selected = Math.min(state.selected, Math.max(0, state.threads.length - 1));
  toast('Done ✓');
  const wasOpen = Boolean(state.thread);
  if (wasOpen && state.settings.behavior.archiveAdvances && state.threads[state.selected]) {
    openThread(state.threads[state.selected]);
  } else {
    showList();
    renderList();
  }
  if (!wasOpen) renderList();
}

async function toggleStar() {
  const meta = state.threadMeta || state.threads[state.selected];
  if (!meta) return;
  const starring = !meta.starred;
  meta.starred = starring;
  updateStarButton();
  renderListIfVisible();
  try {
    await api(`/api/threads/${meta.id}/modify`, {
      method: 'POST',
      body: starring ? { addLabelIds: ['STARRED'] } : { removeLabelIds: ['STARRED'] },
    });
  } catch (err) {
    meta.starred = !starring;
    toast('Star failed: ' + err.message);
  }
}

function renderListIfVisible() {
  if (!$('#list-view').classList.contains('hidden')) renderList();
}

function openMovePalette() {
  const meta = state.threadMeta || state.threads[state.selected];
  if (!meta) return;
  const overlay = $('#move-palette');
  const wrap = $('#move-options');
  wrap.innerHTML = '';
  state.queues.filter((q) => !['INBOX', 'STARRED'].includes(q.labelId)).forEach((q) => {
    const btn = document.createElement('button');
    btn.textContent = `${q.icon}  ${displayName(q.name)}`;
    btn.onclick = async () => {
      overlay.classList.add('hidden');
      try {
        await api(`/api/threads/${meta.id}/modify`, {
          method: 'POST',
          body: {
            addLabelIds: [q.labelId],
            removeLabelIds: state.currentQueue && state.currentQueue.labelId !== q.labelId && !state.currentQueue.q
              ? [state.currentQueue.labelId] : [],
          },
        });
        toast(`Moved to ${displayName(q.name)}`);
        const idx = state.threads.indexOf(meta);
        if (idx >= 0) state.threads.splice(idx, 1);
        if (state.thread) showList();
        renderList();
      } catch (err) { toast('Move failed: ' + err.message); }
    };
    wrap.appendChild(btn);
  });
  overlay.classList.remove('hidden');
}

// ---------------------------------------------------------------- composer

function openComposer(mode) {
  const isNew = mode === 'new';
  state.composer.mode = mode;
  $('#composer').classList.remove('hidden');
  $('#compose-fields').classList.toggle('hidden', !isNew);
  $('#include-quote').parentElement.classList.toggle('hidden', isNew);
  if (isNew) {
    $('#composer-title').textContent = 'New message';
  } else {
    const msgs = state.thread.messages;
    const last = msgs[msgs.length - 1];
    state.composer.messageId = last.id;
    $('#composer-title').textContent =
      (mode === 'replyAll' ? 'Reply all — ' : 'Reply — ') + (last.from.name || last.from.email);
  }
  $('#md-input').value = '';
  updatePreview();
  $('#md-input').focus();
}

function closeComposer() {
  $('#composer').classList.add('hidden');
  state.composer.mode = null;
}

let previewTimer;
function updatePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => {
    const md = $('#md-input').value;
    $('#md-preview').innerHTML = window.marked ? marked.parse(md) : esc(md);
  }, 120);
}

async function send() {
  const md = $('#md-input').value.trim();
  if (!md) return toast('Nothing to send yet');
  const btn = $('#btn-send');
  btn.disabled = true;
  $('#send-status').textContent = 'Sending…';
  try {
    if (state.composer.mode === 'new') {
      await api('/api/send', {
        method: 'POST',
        body: {
          to: $('#f-to').value,
          cc: $('#f-cc').value,
          subject: $('#f-subject').value,
          markdown: md,
        },
      });
    } else {
      await api(`/api/threads/${state.thread.id}/reply`, {
        method: 'POST',
        body: {
          messageId: state.composer.messageId,
          markdown: md,
          replyAll: state.composer.mode === 'replyAll',
          includeQuote: $('#include-quote').checked,
        },
      });
    }
    closeComposer();
    toast('Sent ✓');
  } catch (err) {
    toast('Send failed: ' + err.message, 4000);
  } finally {
    btn.disabled = false;
    $('#send-status').textContent = '';
  }
}

// ---------------------------------------------------------------- settings UI

function openSettings() {
  const s = state.settings;
  $$('#preset-row .preset').forEach((b) =>
    b.classList.toggle('active', b.dataset.preset === s.theme.preset));
  $('#s-accent').value = s.theme.accent;
  $('#s-reading').value = s.fonts.reading;
  $('#s-size').value = s.fonts.size;
  $('#s-size-val').textContent = s.fonts.size + 'px';
  $('#s-measure').value = s.layout.measure;
  $('#s-measure-val').textContent = s.layout.measure + 'ch';
  $('#s-reader').checked = s.behavior.readerMode;
  $('#s-images').checked = s.behavior.loadImages;
  $('#s-counts').checked = s.layout.showCounts;
  $('#s-advance').checked = s.behavior.archiveAdvances;
  $('#settings-drawer').classList.remove('hidden');
}

function wireSettings() {
  $('#btn-settings').onclick = openSettings;
  $('#btn-settings-close').onclick = () => $('#settings-drawer').classList.add('hidden');
  $$('#preset-row .preset').forEach((b) => {
    b.onclick = async () => {
      await saveSettings({ theme: { preset: b.dataset.preset } });
      openSettings();
    };
  });
  $('#s-accent').onchange = (e) => saveSettings({ theme: { accent: e.target.value } });
  $('#s-reading').onchange = (e) => saveSettings({ fonts: { reading: e.target.value } });
  $('#s-size').oninput = (e) => {
    $('#s-size-val').textContent = e.target.value + 'px';
    document.documentElement.style.setProperty('--size', e.target.value + 'px');
  };
  $('#s-size').onchange = (e) => saveSettings({ fonts: { size: Number(e.target.value) } });
  $('#s-measure').oninput = (e) => {
    $('#s-measure-val').textContent = e.target.value + 'ch';
    document.documentElement.style.setProperty('--measure', e.target.value + 'ch');
  };
  $('#s-measure').onchange = (e) => saveSettings({ layout: { measure: Number(e.target.value) } });
  $('#s-reader').onchange = (e) => saveSettings({ behavior: { readerMode: e.target.checked } });
  $('#s-images').onchange = (e) => saveSettings({ behavior: { loadImages: e.target.checked } });
  $('#s-counts').onchange = async (e) => {
    await saveSettings({ layout: { showCounts: e.target.checked } });
    if (e.target.checked) refreshCounts(); else renderQueues();
  };
  $('#s-advance').onchange = (e) => saveSettings({ behavior: { archiveAdvances: e.target.checked } });
}

// ---------------------------------------------------------------- keyboard

function inEditable(e) {
  const t = e.target;
  return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
}

function wireKeys() {
  document.addEventListener('keydown', (e) => {
    // Composer shortcuts work even while typing.
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && state.composer.mode) {
      e.preventDefault();
      return send();
    }
    if (e.key === 'Escape') {
      if (state.composer.mode) return closeComposer();
      if (!$('#move-palette').classList.contains('hidden')) return $('#move-palette').classList.add('hidden');
      if (!$('#help').classList.contains('hidden')) return $('#help').classList.add('hidden');
      if (!$('#settings-drawer').classList.contains('hidden')) return $('#settings-drawer').classList.add('hidden');
      if (state.thread) { showList(); renderList(); }
      return;
    }
    if (inEditable(e)) return;

    const inThread = Boolean(state.thread);
    switch (e.key) {
      case 'j': moveSelection(1); if (inThread) openThread(state.threads[state.selected]); break;
      case 'k': moveSelection(-1); if (inThread) openThread(state.threads[state.selected]); break;
      case 'Enter':
      case 'o':
        if (!inThread && state.threads[state.selected]) openThread(state.threads[state.selected]);
        break;
      case 'u': if (inThread) { showList(); renderList(); } break;
      case 'e': archiveCurrent(); break;
      case 's': toggleStar(); break;
      case 'm': openMovePalette(); break;
      case 'v':
        if (inThread) {
          state.viewMode = state.viewMode === 'reader' ? 'original' : 'reader';
          renderMessages();
        }
        break;
      case 'r': if (inThread) { e.preventDefault(); openComposer('reply'); } break;
      case 'R': if (inThread) { e.preventDefault(); openComposer('replyAll'); } break;
      case 'c': e.preventDefault(); openComposer('new'); break;
      case '/': e.preventDefault(); $('#search').focus(); break;
      case '?': $('#help').classList.toggle('hidden'); break;
      default:
        if (/^[1-9]$/.test(e.key)) {
          const q = state.queues[Number(e.key) - 1];
          if (q) selectQueue(q);
        }
    }
  });
}

// ---------------------------------------------------------------- wiring

function wire() {
  $('#btn-back').onclick = () => { showList(); renderList(); };
  $('#btn-archive').onclick = archiveCurrent;
  $('#btn-star').onclick = toggleStar;
  $('#btn-move').onclick = openMovePalette;
  $('#btn-view-toggle').onclick = () => {
    state.viewMode = state.viewMode === 'reader' ? 'original' : 'reader';
    renderMessages();
  };
  $('#btn-reply').onclick = () => openComposer('reply');
  $('#btn-reply-all').onclick = () => openComposer('replyAll');
  $('#btn-compose').onclick = () => openComposer('new');
  $('#btn-composer-close').onclick = closeComposer;
  $('#btn-send').onclick = send;
  $('#md-input').addEventListener('input', updatePreview);
  $('#btn-help').onclick = () => $('#help').classList.toggle('hidden');
  $('#help').onclick = (e) => { if (e.target.id === 'help') $('#help').classList.add('hidden'); };
  $('#move-palette').onclick = (e) => { if (e.target.id === 'move-palette') $('#move-palette').classList.add('hidden'); };
  $('#search').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const q = e.target.value.trim();
      if (q) {
        state.currentQueue = { q, name: `“${q}”` };
        $('#queue-title').textContent = `Search: ${q}`;
        state.doneThisSession = 0;
        showList();
        loadThreads();
      }
      e.target.blur();
    }
  });
  wireSettings();
  wireKeys();
}

wire();
boot().catch((err) => {
  console.error(err);
  toast('Startup problem: ' + err.message, 5000);
});
