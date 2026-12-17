# Network

A local-first, end-to-end encrypted personal networking app, built around Chris Fralic's
[“How to Become Insanely Well-Connected”](https://review.firstround.com/how-to-become-insanely-well-connected/).

It helps you keep in touch on purpose: reminders to reconnect, paced by how close you want to
get to each person; reminders to re-check their profile for job changes; follow-ups after
meetings; and a "give before you ask" check, with your response rate measured against an 80% goal.

## Privacy model

- **Your data lives on your devices.** Each device keeps a SQLite database (in the browser via
  [Evolu](https://www.evolu.dev), backed by OPFS).
- **Passkey-protected.** A passkey (WebAuthn PRF) unlocks the on-device database.
- **Recovery phrase.** Your encryption key comes from a 24-word phrase. Write it down: it is the
  only way to restore your data on a new device.
- **Sync is optional and end-to-end encrypted.** It is off by default. If you point the app at a
  relay (ideally one you host), the relay stores only ciphertext. This has been verified: the
  relay's database contains no readable names, notes or table names.
- **AI (planned).** Ollama on your own machine handles routine and sensitive work. The Claude API,
  called directly from your device with your own key, handles harder reasoning, and only on text
  that has been redacted locally first.

## Layout

```
packages/core   Platform-independent logic (cadence engine, reminders, outreach metrics), unit-tested.
                Shared by the web app and the future Expo phone app.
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
