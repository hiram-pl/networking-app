import { createIdFromString, createOwnerWebSocketTransport, NonEmptyTrimmedString1000, RelayUrlFromString } from "@evolu/common";
import { use, useEffect, useState, type FC } from "react";
import { authMode, envRelayUrl, run, SyncSettingsId, syncSettingsQuery, useEvolu, useOwnerSyncStatus, useQuery } from "../db.ts";
import { Button, Card, Field, inputClass, Muted } from "./ui.tsx";

const SYNC_SETTINGS_ID = SyncSettingsId.orThrow(createIdFromString("sync-settings"));

/** The relay this device syncs through: its saved setting, else the dev default. */
const useRelayUrl = (): string | null => {
  const rows = useQuery(syncSettingsQuery);
  return rows.length ? (rows[0]!.relayUrl ?? null) : envRelayUrl;
};

/** Headless: syncs your data through the chosen relay, with your OwnerId in the URL. */
export const RelaySync: FC = () => {
  const evolu = useEvolu();
  const url = useRelayUrl();
  useEffect(() => {
    if (!url) return;
    const parsed = RelayUrlFromString.fromUnknown(url);
    if (!parsed.ok) return;
    return evolu.useOwner(evolu.appOwner, {
      transports: [createOwnerWebSocketTransport({ url: parsed.value, ownerId: evolu.appOwner.id })],
    });
  }, [evolu, url]);
  return null;
};

type TestState = { kind: "idle" } | { kind: "testing" } | { kind: "ok" } | { kind: "fail"; why: string };

const testRelay = (url: string, ownerId: string): Promise<TestState> =>
  new Promise((resolve) => {
    let done = false;
    const finish = (s: TestState, ws?: WebSocket) => {
      if (done) return;
      done = true;
      ws?.close();
      resolve(s);
    };
    try {
      const ws = new WebSocket(`${url}?ownerId=${encodeURIComponent(ownerId)}`);
      ws.onopen = () => finish({ kind: "ok" }, ws);
      ws.onerror = () =>
        finish({ kind: "fail", why: "Couldn't connect. Is the relay running, is the address right, and is your owner ID on its allowlist?" }, ws);
      setTimeout(() => finish({ kind: "fail", why: "No answer within 8 seconds." }, ws), 8000);
    } catch (e) {
      finish({ kind: "fail", why: e instanceof Error ? e.message : String(e) });
    }
  });

export const SyncSettings: FC = () => {
  const evolu = useEvolu();
  const current = useRelayUrl();
  const status = useOwnerSyncStatus(run.deps.syncState);
  const persistence = use(evolu.devicePersistence);
  const [draft, setDraft] = useState(current ?? "");
  const [error, setError] = useState<string | null>(null);
  const [test, setTest] = useState<TestState>({ kind: "idle" });
  const [copied, setCopied] = useState(false);
  const ownerId = evolu.appOwner.id;
  const insecure = location.protocol === "https:" && draft.trim().startsWith("ws://");

  useEffect(() => setDraft(current ?? ""), [current]);

  const save = (value: string | null) => {
    setError(null);
    setTest({ kind: "idle" });
    if (value === null) return evolu.upsert("_syncSettings", { id: SYNC_SETTINGS_ID, relayUrl: null });
    const parsed = RelayUrlFromString.fromUnknown(value.trim());
    if (!parsed.ok) return setError("Enter a relay address like wss://your-mac.tailnet-name.ts.net/");
    evolu.upsert("_syncSettings", { id: SYNC_SETTINGS_ID, relayUrl: NonEmptyTrimmedString1000.orThrow(parsed.value) });
  };

  return (
    <Card>
      <h2 className="text-sm font-medium">Storage &amp; sync</h2>
      <ul className="mt-2 space-y-1 text-sm text-slate-600 dark:text-slate-400">
        <li>Protection: {authMode === "passkey" ? "passkey-unlocked device database" : "none (development mode)"}</li>
        <li>
          This device:{" "}
          {persistence === "Persisted"
            ? "storage is persistent"
            : persistence === "NotPersisted"
              ? "nothing is kept (private window)"
              : "the browser may evict data under storage pressure. Install the app or enable sync"}
        </li>
        <li>
          Sync:{" "}
          {current ? (
            <>
              through <span className="font-mono text-xs">{current}</span> ({status.type})
            </>
          ) : (
            "off. Data stays on this device only"
          )}
        </li>
      </ul>

      <div className="mt-3 space-y-2">
        <Muted>
          Sync through your own relay to use the app on several devices. The relay only ever stores encrypted
          data. Run it on your Mac and reach it from your devices over Tailscale (see the README).
        </Muted>
        <div className="rounded-lg bg-slate-50 p-2.5 text-sm dark:bg-slate-800">
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Your owner ID</p>
          <p className="mt-1 font-mono text-xs break-all" data-testid="owner-id">{ownerId}</p>
          <p className="mt-1 text-xs text-slate-500">
            Allow it on your relay: <span className="font-mono">pnpm relay:allow {ownerId}</span>. It isn&apos;t a
            password (your recovery phrase is), but there&apos;s no need to share it.
          </p>
          <div className="mt-1.5">
            <Button
              onClick={() =>
                void navigator.clipboard.writeText(ownerId).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                })
              }
            >
              {copied ? "Copied ✓" : "Copy owner ID"}
            </Button>
          </div>
        </div>
        <Field label="Relay address">
          <input
            className={inputClass}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="wss://your-mac.tailnet-name.ts.net/"
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        {insecure && (
          <p className="text-sm text-amber-700 dark:text-amber-400">
            This page is served over HTTPS, so the browser only allows a wss:// relay.
          </p>
        )}
        {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" disabled={!draft.trim()} onClick={() => save(draft)}>
            Save and sync
          </Button>
          <Button
            disabled={!draft.trim() || test.kind === "testing"}
            onClick={() => {
              const parsed = RelayUrlFromString.fromUnknown(draft.trim());
              if (!parsed.ok) return setError("Enter a relay address like wss://your-mac.tailnet-name.ts.net/");
              setTest({ kind: "testing" });
              void testRelay(parsed.value, ownerId).then(setTest);
            }}
          >
            {test.kind === "testing" ? "Testing…" : "Test connection"}
          </Button>
          {current && <Button onClick={() => save(null)}>Turn sync off</Button>}
        </div>
        {test.kind === "ok" && <p className="text-sm text-emerald-700 dark:text-emerald-400">Connected: the relay accepts this device.</p>}
        {test.kind === "fail" && <p className="text-sm text-red-700 dark:text-red-400">{test.why}</p>}
      </div>
    </Card>
  );
};
