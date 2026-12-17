import { use, useState, type FC } from "react";
import { authMode, run, transports, useEvolu, useOwnerSyncStatus } from "../db.ts";
import { Button, Card, Muted } from "./ui.tsx";

export const Account: FC = () => {
  const evolu = useEvolu();
  const [show, setShow] = useState(false);
  const persistence = use(evolu.devicePersistence);
  const status = useOwnerSyncStatus(run.deps.syncState);

  return (
    <div className="space-y-4">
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
