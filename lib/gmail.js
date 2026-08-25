// Gmail API auth + client plumbing.
//
// Credentials come from data/credentials.json (downloaded from Google Cloud
// Console) or from GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET env vars.
// The OAuth token is persisted to data/token.json and refreshed automatically.

const fs = require('fs');
const path = require('path');
const { google } = require('googleapis');

const DATA_DIR = path.join(__dirname, '..', 'data');
const CREDENTIALS_PATH = path.join(DATA_DIR, 'credentials.json');
const TOKEN_PATH = path.join(DATA_DIR, 'token.json');

const SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.send',
];

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function loadClientConfig(port) {
  let clientId = process.env.GOOGLE_CLIENT_ID;
  let clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (fs.existsSync(CREDENTIALS_PATH)) {
    const raw = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, 'utf8'));
    const cfg = raw.installed || raw.web || raw;
    clientId = cfg.client_id || clientId;
    clientSecret = cfg.client_secret || clientSecret;
  }
  if (!clientId || !clientSecret) return null;
  return {
    clientId,
    clientSecret,
    redirectUri: `http://localhost:${port}/oauth2callback`,
  };
}

function makeOAuthClient(port) {
  const cfg = loadClientConfig(port);
  if (!cfg) return null;
  const client = new google.auth.OAuth2(cfg.clientId, cfg.clientSecret, cfg.redirectUri);
  client.on('tokens', (tokens) => {
    // Merge so a refresh response (which omits refresh_token) doesn't clobber it.
    const existing = fs.existsSync(TOKEN_PATH)
      ? JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf8'))
      : {};
    ensureDataDir();
    fs.writeFileSync(TOKEN_PATH, JSON.stringify({ ...existing, ...tokens }, null, 2));
  });
  if (fs.existsSync(TOKEN_PATH)) {
    client.setCredentials(JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf8')));
  }
  return client;
}

function hasToken() {
  return fs.existsSync(TOKEN_PATH);
}

function authUrl(client) {
  return client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: SCOPES,
  });
}

async function exchangeCode(client, code) {
  const { tokens } = await client.getToken(code);
  client.setCredentials(tokens);
  ensureDataDir();
  fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens, null, 2));
}

function gmailFor(client) {
  return google.gmail({ version: 'v1', auth: client });
}

module.exports = {
  makeOAuthClient,
  loadClientConfig,
  hasToken,
  authUrl,
  exchangeCode,
  gmailFor,
  TOKEN_PATH,
  CREDENTIALS_PATH,
};
