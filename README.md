# Network

A local-first, end-to-end encrypted personal networking app, built around Chris Fralic's
[“How to Become Insanely Well-Connected”](https://review.firstround.com/how-to-become-insanely-well-connected/).

It helps you keep in touch on purpose: reminders to reconnect, paced by how close you want to
get to each person; reminders to re-check their profile for job changes; follow-ups after
meetings; and a "give before you ask" check, with your response rate measured against an 80% goal.

## What it does

- **Today.** Reconnect, re-check, follow-up, birthday and pre-meeting reminders, ordered by urgency,
  plus a nudge when a message has gone unanswered for a week.
- **People you haven't contacted yet.** Import contacts (LinkedIn `Connections.csv`, any contacts CSV,
  or vCard), parsed on your device, with duplicates detected. Never-contacted people don't trigger
  reconnect reminders. Instead, Today suggests a few first messages a week (you set the pace), starting
  with people you most want to know and warm paths. Each comes with a give-first draft.
- **Give first.** A list of what you can offer, matched to the needs your contacts have mentioned.
- **Intros.** Suggested introductions (one person's need ↔ another's expertise or past advice), done
  double opt-in: ask the helper first, then the other person, and send the intro only when both say yes.
- **Trips / city mode.** Add a trip and see who you know in that city ("NYC" matches "New York"),
  ordered by how close you want to get and how long it's been, with coffee-invite drafts.
- **Dream list** with warm paths, a **pre-meeting dossier**, **transcripts** with AI analysis,
  **Ask** (search everyone's advice, or find who would know) and a **wisdom** library.
- **Encrypted backup.** Download a passphrase-encrypted file (AES-256-GCM, PBKDF2) of everything
  except your API key, and restore it later. It works without any server.

## Privacy model

- **Your data lives on your devices.** Each device keeps a SQLite database (in the browser via
  [Evolu](https://www.evolu.dev), backed by OPFS).
- **Passkey-protected.** A passkey (WebAuthn PRF) unlocks the on-device database.
- **Recovery phrase.** Your encryption key comes from a 24-word phrase. Write it down: it is the
  only way to restore your data on a new device.
- **Sync is optional and end-to-end encrypted.** It is off by default, and each device chooses its
  relay on the Me tab. The relay stores only ciphertext. This has been verified: the relay's
  database contains no readable names, notes or table names. See [Your own sync relay](#your-own-sync-relay).
- **AI, split by sensitivity.** See below.

## AI

| Task | Runs on | What leaves your device |
|---|---|---|
| Transcript analysis (summary, facts, needs, expertise, advice, follow-ups) | Ollama, locally | Nothing |
| Semantic search index (embeddings) | Ollama, locally | Nothing |
| Ask your network / combine advice | Claude (or Ollama in local-only mode) | Notes with people's names → `[P1]`, companies → `[C1]`, emails and phone numbers removed, private facts left out |
| Dossier web research | Claude with web search | Only name, title, company, city and public links |

- The app shows exactly what will be sent before anything goes to Claude, and restores names
  on-device in the answer.
- Your Claude API key is entered in the app and stored only in the device's local database
  (a local-only table, never synced, never in this repo). Calls go straight from your device to
  Anthropic; the API doesn't train on your data by default.
- A **Local only** switch keeps everything on your computer.
- Nothing from a transcript is saved until you review it.

### Setting up Ollama

Install [Ollama](https://ollama.com), then:

```bash
ollama pull qwen3:8b            # chat model (~5 GB; fine on 16 GB RAM)
ollama pull nomic-embed-text    # embeddings (~270 MB)
OLLAMA_ORIGINS="http://localhost:5173" ollama serve   # allow the app's origin
```

Add your Claude API key on the **Me** tab (create one in the Claude Console at platform.claude.com).

## Layout

```
packages/core   Platform-independent logic (cadence engine, reminders, outreach metrics, first-outreach
                queue, contact import, intros, city matching, encrypted backup), unit-tested.
                Shared by the web app and the future Expo phone app.
                core/ai: model routing, redaction/pseudonymization, prompts, search, Ollama and Claude clients.
apps/web        Vite + React PWA (mobile-first), with the Evolu schema and UI.
apps/relay      Your personal sync relay (Evolu), locked to your own owner ID.
```

## Your own sync relay

To use the app on more than one device, sync through a relay you run. The relay only stores
encrypted changes, but it is still worth keeping private, and `apps/relay` does that in three ways:

- **It listens on localhost only** (127.0.0.1), so nothing on your Wi-Fi can reach it.
- **You reach it from your devices through [Tailscale](https://tailscale.com)**, a private network
  between your own devices. Nothing is exposed to the internet.
- **It serves only owner IDs you allow.** Anyone else is refused, both to connect and to store data,
  so nobody can fill your disk or claim your owner ID first.

Setup on your Mac:

```bash
pnpm install
pnpm relay:allow <your owner ID>          # from the app: Me → Storage & sync → Copy owner ID
pnpm --filter @networking-app/relay service install   # run in the background, start at login
```

Then install Tailscale on your Mac and phone, sign in to both with the same account, and run:

```bash
tailscale serve --bg --https=8443 http://127.0.0.1:4000
```

On each device, enter `wss://<your-mac>.<your-tailnet>.ts.net:8443/` as the relay on the Me tab, then
press **Test connection** and **Save and sync**. A new device restored from your recovery phrase also
needs the relay entered, because the setting stays on each device.

To use the web app on your phone too, publish a real (passkey) build, serve it on localhost, and let
Tailscale put it on your private network (the macOS Tailscale app can't serve files directly):

```bash
pnpm publish:local                           # build, copy to ~/Library/Application Support/networking-app-web
sh scripts/macos-web-service.sh install      # serve it on 127.0.0.1:4173, start at login
tailscale serve --bg http://127.0.0.1:4173   # https://<your-mac>.<your-tailnet>.ts.net/
```

Run `pnpm publish:local` again after pulling changes. It refuses to publish a dev build.

A different web address is a separate place to the browser: the first time you open the app there,
choose **Restore from recovery phrase**.

Relay data lives in `~/Library/Application Support/networking-app-relay`, logs in
`~/Library/Logs/networking-app-relay.log`. `service status` and `service uninstall` do what they say.
Sync only happens while your Mac is on; every device keeps working offline and catches up later.

## Development

Requires Node ≥ 24 and pnpm.

```bash
pnpm install
pnpm test                         # core unit tests
pnpm dev                          # http://localhost:5173 (passkey mode)
VITE_AUTH=instant pnpm dev        # no passkey; dev only, never real data
```

To try sync locally, run `pnpm relay`, allow your owner ID (below), and enter `ws://localhost:4000/`
as the relay on the Me tab. (`VITE_RELAY_URL` sets a default relay for development.)

> **Schema rule:** Evolu schemas are append-only. Never rename, remove or retype a table or
> column in `apps/web/src/db.ts`; only add new ones.

## Never commit personal data

This repo is public. Contacts, transcripts, exports and `.env*` files are gitignored. Sample and
test data must be fictional.
