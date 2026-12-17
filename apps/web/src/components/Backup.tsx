import { sqliteFalse } from "@evolu/common";
import { BackupError, decryptBackup, encryptBackup, MIN_PASSPHRASE_LENGTH } from "@networking-app/core";
import { useState, type FC } from "react";
import { BACKUP_TABLES, backupQuery, Schema, useEvolu } from "../db.ts";
import { Button, Card, Field, inputClass, Muted } from "./ui.tsx";

interface BackupPayload {
  readonly app: "networking-app";
  readonly tables: Record<string, ReadonlyArray<Record<string, unknown>>>;
}

type ColumnType = { fromUnknown: (v: unknown) => { ok: true; value: unknown } | { ok: false } };

/** Encrypted backup files: download one now and then; restore merges it back in. */
export const Backup: FC = () => {
  const evolu = useEvolu();
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [restorePass, setRestorePass] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const exportBackup = async () => {
    if (pass.length < MIN_PASSPHRASE_LENGTH) return setStatus(`Use a passphrase of at least ${MIN_PASSPHRASE_LENGTH} characters.`);
    if (pass !== pass2) return setStatus("The passphrases don't match.");
    setBusy(true);
    setStatus("Encrypting…");
    try {
      const tables: Record<string, ReadonlyArray<Record<string, unknown>>> = {};
      for (const t of BACKUP_TABLES) tables[t] = (await evolu.loadQuery(backupQuery(t))) as ReadonlyArray<Record<string, unknown>>;
      const payload: BackupPayload = { app: "networking-app", tables };
      const text = await encryptBackup(payload, pass);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      a.download = `network-backup-${new Date().toISOString().slice(0, 10)}.netbak`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      const n = Object.values(tables).reduce((s, rows) => s + rows.length, 0);
      setStatus(`Backup saved (${n} records). Keep the file and passphrase in separate places.`);
      setPass("");
      setPass2("");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    if (!file) return;
    if (!confirm("Restore merges the backup into your data. Records that exist in both are replaced by the backup's version. Continue?")) return;
    setBusy(true);
    setStatus("Decrypting…");
    try {
      const payload = (await decryptBackup(await file.text(), restorePass)) as BackupPayload;
      if (payload?.app !== "networking-app" || !payload.tables) throw new BackupError("notABackup");
      let restored = 0;
      let skipped = 0;
      for (const table of BACKUP_TABLES) {
        const columns = Schema[table] as unknown as Record<string, ColumnType>;
        for (const row of payload.tables[table] ?? []) {
          const values: Record<string, unknown> = {};
          let ok = true;
          for (const [col, type] of Object.entries(columns)) {
            const r = type.fromUnknown(row[col] ?? null);
            if (!r.ok) {
              ok = false;
              break;
            }
            values[col] = r.value;
          }
          if (!ok) {
            skipped++;
            continue;
          }
          // Bring back records deleted since the backup was made.
          evolu.upsert(table, { ...values, isDeleted: sqliteFalse } as never);
          restored++;
        }
      }
      setStatus(`Restored ${restored} records${skipped ? ` (${skipped} skipped as invalid)` : ""}.`);
      setRestorePass("");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <h2 className="text-sm font-medium">Encrypted backup</h2>
      <Muted>
        A file with all your contacts, notes and transcripts, encrypted with a passphrase you choose. It doesn&apos;t
        include your Claude API key. Without the passphrase nobody (including you) can open it.
      </Muted>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <Field label="Passphrase">
          <input className={inputClass} type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} />
        </Field>
        <Field label="Repeat passphrase">
          <input className={inputClass} type="password" autoComplete="new-password" value={pass2} onChange={(e) => setPass2(e.target.value)} />
        </Field>
      </div>
      <div className="mt-2">
        <Button variant="primary" disabled={busy} onClick={() => void exportBackup()}>Download encrypted backup</Button>
      </div>

      <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-800">
        <p className="text-sm font-medium">Restore</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <input type="file" accept=".netbak,application/json" className="text-sm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <Field label="Backup passphrase">
            <input className={inputClass} type="password" autoComplete="off" value={restorePass} onChange={(e) => setRestorePass(e.target.value)} />
          </Field>
        </div>
        <div className="mt-2">
          <Button disabled={busy || !file || !restorePass} onClick={() => void restore()}>Restore from backup</Button>
        </div>
      </div>
      {status && <p className="mt-2 text-sm">{status}</p>}
    </Card>
  );
};
