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
- **Sync is optional and end-to-end encrypted.** It is off by default. If you point the app at a
  relay (ideally one you host), the relay stores only ciphertext. This has been verified: the
  relay's database contains no readable names, notes or table names.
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
```

## Development

Requires Node ≥ 24 and pnpm.

```bash
pnpm install
pnpm test                         # core unit tests
pnpm dev                          # http://localhost:5173 (passkey mode)
VITE_AUTH=instant pnpm dev        # no passkey; dev only, never real data
```

To try sync locally, run a relay with `PORT=4000 npx @evolu/relay` and then start the app with
`VITE_RELAY_URL=ws://localhost:4000/ pnpm dev`.

> **Schema rule:** Evolu schemas are append-only. Never rename, remove or retype a table or
> column in `apps/web/src/db.ts`; only add new ones.

## Never commit personal data

This repo is public. Contacts, transcripts, exports and `.env*` files are gitignored. Sample and
test data must be fictional.
