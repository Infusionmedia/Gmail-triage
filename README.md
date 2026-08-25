# Stillbox

A calm, self-hosted front door to Gmail — so you never have to open Gmail's UI again.

- **Queues, not an inbox.** The sidebar is your triage labels (Needs Attention, Needs Response, Timely, Todo, New Client Lead, …). You work one queue at a time.
- **Your type, your colors.** Reader mode strips every sender's HTML circus and re-typesets the email in your chosen font, size, line width, and palette. Toggle to the original any time (`v`).
- **Markdown replies.** Write in Markdown with a live preview; Stillbox sends a properly formatted HTML email (with your raw Markdown as the plain-text part, so every client reads it well).
- **ADHD-calm by default.** No unread badges, remote images blocked until you ask, one email at a time, `e` archives and advances. A small "cleared" counter instead of a guilt counter.
- **Keyboard-first.** `j/k` move, `e` done, `r` reply, `m` move to queue, `1–9` jump between queues, `?` shows everything.

No build step, no database. One Node process talking straight to the Gmail API.

## One-time setup (~10 minutes)

Stillbox needs its own key to Google — a free OAuth client in your Google account:

1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a project (call it anything, e.g. "Stillbox").
2. **APIs & Services → Library** → search "Gmail API" → **Enable**.
3. **APIs & Services → OAuth consent screen** → External → fill in the app name and your email. Add yourself (`cristrautner@gmail.com`) as a **test user** — that's all you need; the app never has to be "published."
4. **APIs & Services → Credentials → Create credentials → OAuth client ID** → Application type: **Web application**. Add an authorized redirect URI:
   ```
   http://localhost:8787/oauth2callback
   ```
5. Download the client JSON and save it as `data/credentials.json` in this repo (the `data/` folder is gitignored — nothing secret is ever committed).

Then:

```bash
npm install
npm start
```

Open <http://localhost:8787>, click **Connect Gmail**, approve the two scopes (read/modify + send), and you're in. The token lives in `data/token.json` and refreshes itself.

## Daily use

- The sidebar shows your triage queues in priority order. Press `1` and start at the top.
- Open an email — it renders in *your* typography. Press `v` if you ever need the sender's original design (it's sandboxed in an isolated frame, scripts stripped, tracking images blocked).
- Press `r`, write Markdown, `⌘Enter` to send. "Quote original" is on by default so threads stay legible for the other side.
- Press `e` when you're finished with an email: it's archived, removed from the queue label, and the next one opens automatically.
- `m` moves a thread to a different queue (relabels it in Gmail, so the triage system stays in sync).

## Make it yours

**Settings** (bottom of the sidebar):

- **Mood** — Paper (warm cream), Night (soft dark), Mist (cool gray), plus a custom accent color.
- **Type** — reading font (Literata, Georgia, Inter, Atkinson Hyperlegible, Quattro), text size, line width. Google Fonts load automatically; add more families in `data/settings.json` under `fonts.googleFonts`.
- **Calm** — reader mode, image loading, unread counts, and auto-advance are all toggles.

Everything persists to `data/settings.json`, which you can also edit by hand — including reordering the `queues` list or pointing it at different labels. Label names are resolved to Gmail label IDs at runtime.

## How it fits the triage system

Stillbox doesn't do the triaging — your existing triage automation keeps applying labels (`Needs Attention`, `New Client Lead`, `Invoice/Billing`, …). Stillbox is the *workbench*: it reads those labels as queues, and archiving/moving inside Stillbox updates the same labels, so the two stay in lockstep and Gmail's own UI is never needed.

## Architecture

```
server.js          Express app: OAuth, Gmail API proxy, Markdown → email HTML
lib/gmail.js       OAuth client + token persistence
lib/parse.js       Gmail MIME payload → clean message objects
lib/mime.js        Reply/compose → RFC 2822 multipart message
lib/render.js      marked + sanitize-html: outbound styling, inbound sanitizing
lib/settings.js    data/settings.json with sensible defaults
public/            The UI: one HTML file, one stylesheet, one script. No build.
```

## Image privacy

Two independent layers:

1. **Nothing loads on open.** Every `src` is stripped server-side before the email reaches your browser, so opening a message sends no request to anyone — no "opened at 9:42" signal. Images appear only when you click **Show images** on that email (or enable auto-loading in Settings).
2. **Tracking pixels never load, period.** Before display, images that are ≤2px, styled invisible, or hosted on known open-tracker endpoints (Mailchimp, SendGrid, HubSpot, Klaviyo, `/wf/open`, `/open.gif`, …) are removed outright — even when you show images. Real images you do request are fetched by the local server through `/api/image-proxy` with no cookies, no referrer, and a generic user-agent, then cached for a day, so your browser never talks to the sender's servers directly.

Honest limit: a *content* image served from a unique-per-recipient URL still reveals, when you choose to display it, that your IP fetched it at that moment — the proxy runs on your machine, so it can't hide your address the way Google's proxy does. Default behavior (images off) reveals nothing at all.

Other security notes: sender HTML is sanitized server-side (two profiles: "original" keeps presentation, "reader" strips it); the original view additionally renders inside a sandboxed iframe with scripts disabled; the server binds to `127.0.0.1` only, and the image proxy refuses private/internal addresses at every redirect hop.
