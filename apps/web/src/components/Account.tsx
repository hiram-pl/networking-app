import { NonEmptyTrimmedString1000 } from "@evolu/common";
import { use, useState, type FC } from "react";
import { authMode, myProfileQuery, run, transports, useEvolu, useOwnerSyncStatus, useQuery } from "../db.ts";
import { AiSettings } from "./AiSettings.tsx";
import { Backup } from "./Backup.tsx";
import { Button, Card, Field, inputClass, Muted } from "./ui.tsx";

const OneLiner: FC = () => {
  const profiles = useQuery(myProfileQuery);
  const { insert, update } = useEvolu();
  const current = profiles[0];
  const [text, setText] = useState(current?.oneLiner ?? "");
  const [saved, setSaved] = useState(false);
  const save = () => {
    const v = text.trim() ? NonEmptyTrimmedString1000.fromUnknown(text.trim()) : null;
    if (v && !v.ok) return;
    const oneLiner = v?.value ?? null;
    if (current) update("myProfile", { id: current.id, oneLiner });
    else insert("myProfile", { oneLiner });
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };
  return (
    <Card>
      <h2 className="text-sm font-medium">About me</h2>
      <Muted>Used in forwardable intro requests: who you are, in one or two sentences.</Muted>
      <div className="mt-2 space-y-2">
        <Field label="One-liner">
          <textarea className={inputClass} rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="I'm a Berkeley student working on …" />
        </Field>
        <div className="flex items-center gap-2">
          <Button variant="primary" onClick={save}>Save</Button>
          {saved && <span className="text-sm text-emerald-700 dark:text-emerald-400">Saved ✓</span>}
        </div>
      </div>
    </Card>
  );
};

export const Account: FC = () => {
  const evolu = useEvolu();
  const [show, setShow] = useState(false);
  const persistence = use(evolu.devicePersistence);
  const status = useOwnerSyncStatus(run.deps.syncState);

  return (
    <div className="space-y-4">
      <OneLiner />
      <AiSettings />
      <Card>
        <h2 className="text-sm font-medium">Recovery phrase</h2>
        <Muted>
          Your data is encrypted with a key derived from this phrase. It is the only way to restore your
          data on a new device. Write it down and keep it offline. Anyone with it can read your data.
        </Muted>
        <div className="mt-3">
          <Button onClick={() => setShow(!show)}>{show ? "Hide" : "Show"} recovery phrase</Button>
        </div>
        {show && (
          <textarea
            readOnly
            rows={3}
            value={evolu.appOwner.mnemonic ?? ""}
            className="mt-3 w-full rounded-lg bg-slate-50 p-2 font-mono text-sm dark:bg-slate-800"
          />
        )}
      </Card>

      <Backup />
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
            {transports.length === 0
              ? "off. Data stays on this device only"
              : `relay configured (${status.type})`}
          </li>
        </ul>
      </Card>
    </div>
  );
};
