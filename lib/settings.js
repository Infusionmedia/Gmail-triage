// User settings, persisted to data/settings.json (gitignored — it's personal).

const fs = require('fs');
const path = require('path');

const SETTINGS_PATH = path.join(__dirname, '..', 'data', 'settings.json');

const DEFAULTS = {
  theme: {
    preset: 'paper', // paper | night | mist | custom
    accent: '#8a5a44',
    custom: { bg: '#f7f4ee', surface: '#fffdf9', ink: '#2b2620', muted: '#8b8377' },
  },
  fonts: {
    ui: "'Inter', system-ui, -apple-system, sans-serif",
    reading: "'Literata', Georgia, serif",
    mono: "'JetBrains Mono', ui-monospace, Menlo, monospace",
    googleFonts: ['Inter:wght@400;500;600', 'Literata:opsz,wght@7..72,400;7..72,600', 'JetBrains Mono:wght@400;500'],
    size: 16,
  },
  layout: {
    measure: 66, // reading width in ch
    density: 'cozy', // cozy | compact
    showCounts: false, // unread badges off by default — calmer
  },
  behavior: {
    readerMode: true, // re-typeset emails in your fonts by default
    loadImages: false, // block remote images (privacy + calm) until clicked
    markReadOnOpen: true,
    archiveAdvances: true, // archive moves you to the next email automatically
  },
  // Sidebar queues: label *names* resolved to IDs at runtime, so this file
  // works across accounts. Order = display order.
  queues: [
    { name: 'Needs Attention', icon: '●' },
    { name: '✒️ Needs Response', icon: '✒' },
    { name: '⏰ Timely', icon: '⏰' },
    { name: '✅ Todo', icon: '✔' },
    { name: 'New Client Lead', icon: '★' },
    { name: 'Active Client Issue', icon: '!' },
    { name: 'Scheduling Request', icon: '◷' },
    { name: 'Invoice/Billing', icon: '$' },
    { name: 'Newsletter', icon: '≡' },
  ],
};

function deepMerge(base, over) {
  if (Array.isArray(base) || Array.isArray(over)) return over !== undefined ? over : base;
  if (typeof base === 'object' && base && typeof over === 'object' && over) {
    const out = { ...base };
    for (const k of Object.keys(over)) out[k] = deepMerge(base[k], over[k]);
    return out;
  }
  return over !== undefined ? over : base;
}

function load() {
  try {
    const saved = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
    return deepMerge(DEFAULTS, saved);
  } catch {
    return JSON.parse(JSON.stringify(DEFAULTS));
  }
}

function save(settings) {
  const merged = deepMerge(load(), settings);
  fs.mkdirSync(path.dirname(SETTINGS_PATH), { recursive: true });
  fs.writeFileSync(SETTINGS_PATH, JSON.stringify(merged, null, 2));
  return merged;
}

module.exports = { load, save, DEFAULTS };
