import { OwnerId } from "@evolu/common";
import { existsSync, readFileSync, statSync } from "node:fs";

/**
 * Who this relay serves. Evolu relays admit anyone who names an OwnerId, and an
 * OwnerId isn't a secret, so real access control comes from where the relay
 * listens (localhost behind Tailscale). This is defense in depth on top: only
 * listed owners may connect, and only they may write, so nobody else can store
 * data here or claim your OwnerId's write key first.
 */

/** One OwnerId per line; blank lines and `#` comments are ignored. */
export const parseOwnerList = (text: string): { owners: Set<string>; invalid: string[] } => {
  const owners = new Set<string>();
  const invalid: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) continue;
    if (OwnerId.fromUnknown(line).ok) owners.add(line);
    else invalid.push(line);
  }
  return { owners, invalid };
};

/** Reads the allowlist file, re-reading only when it changes, so `allow` needs no restart. */
export const createAllowlistFile = (path: string) => {
  let cached: { mtimeMs: number; size: number; owners: Set<string> } | null = null;
  return (): Set<string> => {
    if (!existsSync(path)) return new Set();
    const st = statSync(path);
    if (!cached || cached.mtimeMs !== st.mtimeMs || cached.size !== st.size)
      cached = { mtimeMs: st.mtimeMs, size: st.size, owners: parseOwnerList(readFileSync(path, "utf8")).owners };
    return cached.owners;
  };
};

export interface OwnerPolicy {
  readonly isOwnerAllowed: (ownerId: string) => boolean;
  readonly isOwnerWithinQuota: (ownerId: string, requiredBytes: number) => boolean;
}

export const createOwnerPolicy = (input: {
  allowed: () => ReadonlySet<string>;
  maxOwnerBytes: number;
  onReject?: (what: "connect" | "write", ownerId: string) => void;
}): OwnerPolicy => ({
  isOwnerAllowed: (ownerId) => {
    const ok = input.allowed().has(ownerId);
    if (!ok) input.onReject?.("connect", ownerId);
    return ok;
  },
  // An admitted connection can name other owners, so writes are checked per owner too.
  isOwnerWithinQuota: (ownerId, requiredBytes) => {
    const ok = input.allowed().has(ownerId) && requiredBytes <= input.maxOwnerBytes;
    if (!ok) input.onReject?.("write", ownerId);
    return ok;
  },
});

/** Shortened for logs: enough to recognize, not enough to name the owner. */
export const shortId = (id: string): string => (id.length > 8 ? `${id.slice(0, 4)}…${id.slice(-2)}` : id);
