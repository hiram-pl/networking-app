#!/usr/bin/env node
/**
 * Personal Evolu relay.
 *
 *   pnpm --filter @networking-app/relay start         run the relay
 *   pnpm --filter @networking-app/relay allow <id>    allow an OwnerId (from the app's Me tab)
 *   pnpm --filter @networking-app/relay list          show allowed owners
 *
 * Settings (environment):
 *   RELAY_PORT          default 4000
 *   RELAY_HOST          default 127.0.0.1 (localhost only; expose it with `tailscale serve`)
 *   RELAY_DATA_DIR      default ~/Library/Application Support/networking-app-relay (macOS)
 *   RELAY_MAX_OWNER_MB  default 2048
 */
import { createConsole, createConsoleFormatter, OwnerId, Port, PortFromString } from "@evolu/common";
import { installPolyfills } from "@evolu/common/polyfills";
import { createRelay, createRelayDeps, runMain } from "@evolu/nodejs";
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Server } from "node:http";
import { homedir, platform } from "node:os";
import { join } from "node:path";
import { createAllowlistFile, createOwnerPolicy, parseOwnerList, shortId } from "./policy.ts";

const env = process.env;
const dataDir =
  env.RELAY_DATA_DIR ??
  (platform() === "darwin"
    ? join(homedir(), "Library", "Application Support", "networking-app-relay")
    : join(env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"), "networking-app-relay"));
const allowlistPath = join(dataDir, "allowed-owners.txt");

const ensureDataDir = () => {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  if (!existsSync(allowlistPath))
    writeFileSync(allowlistPath, "# OwnerIds this relay serves, one per line. Find yours on the app's Me tab.\n", { mode: 0o600 });
};

const [command, arg] = process.argv.slice(2);

if (command === "allow") {
  if (!arg || !OwnerId.fromUnknown(arg.trim()).ok) {
    console.error("Usage: allow <OwnerId>   (copy it from the app: Me → Sync → Your owner ID)");
    process.exit(1);
  }
  ensureDataDir();
  const { owners } = parseOwnerList(readFileSync(allowlistPath, "utf8"));
  if (owners.has(arg.trim())) console.log("Already allowed.");
  else {
    appendFileSync(allowlistPath, `${arg.trim()}\n`);
    console.log(`Allowed ${shortId(arg.trim())}. A running relay picks this up without a restart.`);
  }
  process.exit(0);
}

if (command === "list") {
  ensureDataDir();
  const { owners, invalid } = parseOwnerList(readFileSync(allowlistPath, "utf8"));
  console.log(owners.size ? [...owners].join("\n") : "No owners allowed yet.");
  if (invalid.length) console.error(`Ignored ${invalid.length} invalid line(s) in ${allowlistPath}`);
  process.exit(0);
}

if (command !== undefined) {
  console.error(`Unknown command "${command}". Use: start (no command), allow <OwnerId>, list.`);
  process.exit(1);
}

// ---- serve
installPolyfills();
ensureDataDir();
chmodSync(dataDir, 0o700);

const host = env.RELAY_HOST ?? "127.0.0.1";
const portResult = env.RELAY_PORT ? PortFromString.fromUnknown(env.RELAY_PORT) : { ok: true as const, value: Port.orThrow(4000) };
if (!portResult.ok) {
  console.error(`Invalid RELAY_PORT: ${env.RELAY_PORT}`);
  process.exit(1);
}
const maxOwnerMb = Number(env.RELAY_MAX_OWNER_MB ?? 2048);
if (!Number.isFinite(maxOwnerMb) || maxOwnerMb <= 0) {
  console.error(`Invalid RELAY_MAX_OWNER_MB: ${env.RELAY_MAX_OWNER_MB}`);
  process.exit(1);
}

// Evolu's Node relay listens on every interface and has no host option. Bind it
// to RELAY_HOST instead, so nothing else on your network can reach it.
const listen = Server.prototype.listen;
Server.prototype.listen = function (this: Server, ...args: unknown[]) {
  const call = listen as (this: Server, ...a: unknown[]) => Server;
  return args.length === 1 && typeof args[0] === "number" ? call.call(this, args[0], host) : call.apply(this, args);
} as typeof Server.prototype.listen;

const allowed = createAllowlistFile(allowlistPath);
const deps = {
  ...createRelayDeps(),
  console: createConsole({ formatter: createConsoleFormatter()({ timestampFormat: "relative" }) }),
};
const policy = createOwnerPolicy({
  allowed,
  maxOwnerBytes: Math.floor(maxOwnerMb * 1024 * 1024),
  onReject: (what, ownerId) => deps.console.warn(`Refused ${what} for owner ${shortId(ownerId)} (not on the allowlist or over quota)`),
});

if (allowed().size === 0)
  deps.console.warn(`No owners allowed yet, so every connection is refused. Run: pnpm --filter @networking-app/relay allow <OwnerId>`);

await runMain(deps)((run) => {
  // The relay keeps its SQLite database in the working directory.
  process.chdir(dataDir);
  deps.console.info(`Relay on ws://${host}:${portResult.value}/ · data in ${dataDir} · ${allowed().size} owner(s) allowed`);
  return run(
    createRelay({
      port: portResult.value,
      isOwnerAllowed: (ownerId) => policy.isOwnerAllowed(ownerId),
      isOwnerWithinQuota: (ownerId, requiredBytes) => policy.isOwnerWithinQuota(ownerId, requiredBytes),
    }),
  );
});
