/**
 * Encrypted backup files: your data, gzipped, then encrypted with AES-256-GCM
 * under a key derived from a passphrase (PBKDF2-SHA-256). A safety net that
 * doesn't depend on any service. Without the passphrase the file is useless.
 */

export const BACKUP_FORMAT = "networking-app-backup";
export const BACKUP_VERSION = 1;
export const DEFAULT_KDF_ITERATIONS = 600_000;
export const MIN_PASSPHRASE_LENGTH = 10;

export interface BackupEnvelope {
  readonly format: typeof BACKUP_FORMAT;
  readonly version: number;
  readonly createdAt: string;
  readonly kdf: { readonly name: "PBKDF2"; readonly hash: "SHA-256"; readonly iterations: number; readonly salt: string };
  readonly cipher: { readonly name: "AES-GCM"; readonly iv: string };
  readonly data: string;
}

export class BackupError extends Error {
  constructor(readonly reason: "notABackup" | "unsupportedVersion" | "wrongPassphrase" | "weakPassphrase") {
    super(
      {
        notABackup: "That file isn't a backup from this app.",
        unsupportedVersion: "This backup was made by a newer version of the app.",
        wrongPassphrase: "Wrong passphrase, or the file is damaged.",
        weakPassphrase: `Use a passphrase of at least ${MIN_PASSPHRASE_LENGTH} characters.`,
      }[reason],
    );
  }
}

const toB64 = (bytes: Uint8Array): string => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromB64 = (b64: string): Uint8Array<ArrayBuffer> => {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};

const pipe = async (bytes: Uint8Array<ArrayBuffer>, t: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(t)).arrayBuffer());

const deriveKey = async (passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number) => {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
};

export const encryptBackup = async (
  payload: unknown,
  passphrase: string,
  { iterations = DEFAULT_KDF_ITERATIONS, now = new Date() }: { iterations?: number; now?: Date } = {},
): Promise<string> => {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) throw new BackupError("weakPassphrase");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, iterations);
  const plain = await pipe(new TextEncoder().encode(JSON.stringify(payload)), new CompressionStream("gzip"));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
  const envelope: BackupEnvelope = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: now.toISOString(),
    kdf: { name: "PBKDF2", hash: "SHA-256", iterations, salt: toB64(salt) },
    cipher: { name: "AES-GCM", iv: toB64(iv) },
    data: toB64(sealed),
  };
  return JSON.stringify(envelope);
};

export const decryptBackup = async (fileText: string, passphrase: string): Promise<unknown> => {
  let env: BackupEnvelope;
  try {
    env = JSON.parse(fileText) as BackupEnvelope;
  } catch {
    throw new BackupError("notABackup");
  }
  if (env?.format !== BACKUP_FORMAT || !env.kdf || !env.cipher || typeof env.data !== "string") throw new BackupError("notABackup");
  if (env.version > BACKUP_VERSION) throw new BackupError("unsupportedVersion");
  const key = await deriveKey(passphrase, fromB64(env.kdf.salt), env.kdf.iterations);
  let plain: Uint8Array<ArrayBuffer>;
  try {
    plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(env.cipher.iv) }, key, fromB64(env.data)));
  } catch {
    throw new BackupError("wrongPassphrase");
  }
  return JSON.parse(new TextDecoder().decode(await pipe(plain, new DecompressionStream("gzip"))));
};
