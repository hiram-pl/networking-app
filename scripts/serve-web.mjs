#!/usr/bin/env node
// Serves the published app (scripts/publish-local.sh) on localhost only, for
// `tailscale serve` to put on your private network. No dependencies.
import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { extname, join, resolve, sep } from "node:path";

const ROOT = resolve(process.env.WEB_DIR ?? join(homedir(), "Library", "Application Support", "networking-app-web"));
const PORT = Number(process.env.WEB_PORT ?? 4173);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
};

const fileAt = (path) => {
  try {
    const st = statSync(path);
    if (st.isFile()) return path;
    if (st.isDirectory()) return fileAt(join(path, "index.html"));
  } catch {}
  return null;
};

createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") return res.writeHead(405).end();
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  } catch {
    return res.writeHead(400).end();
  }
  const target = resolve(ROOT, `.${pathname}`);
  if (target !== ROOT && !target.startsWith(ROOT + sep)) return res.writeHead(403).end();
  // Unknown paths without an extension get the app (single-page app).
  const file = fileAt(target) ?? (extname(pathname) ? null : fileAt(join(ROOT, "index.html")));
  if (!file) return res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
  const hashed = file.includes(`${sep}assets${sep}`);
  res.writeHead(200, {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    "cache-control": hashed ? "public, max-age=31536000, immutable" : "no-cache",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  });
  if (req.method === "HEAD") return res.end();
  createReadStream(file).pipe(res);
}).listen(PORT, "127.0.0.1", () => console.log(`Serving ${ROOT} on http://127.0.0.1:${PORT}/`));
