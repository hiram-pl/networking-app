import { createIdFromString } from "@evolu/common";
import { mkdtempSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createAllowlistFile, createOwnerPolicy, parseOwnerList, shortId } from "./policy.ts";

const A = createIdFromString("owner-a");
const B = createIdFromString("owner-b");

test("parses owner list, skipping comments and invalid lines", () => {
  const { owners, invalid } = parseOwnerList(`# mine\n${A}  # laptop\n\nnot-an-id\n${A}\n`);
  expect([...owners]).toEqual([A]);
  expect(invalid).toEqual(["not-an-id"]);
});

test("only allowed owners connect or write, and writes respect the quota", () => {
  const rejected: string[] = [];
  const p = createOwnerPolicy({ allowed: () => new Set([A]), maxOwnerBytes: 100, onReject: (w, id) => rejected.push(`${w}:${id}`) });
  expect(p.isOwnerAllowed(A)).toBe(true);
  expect(p.isOwnerAllowed(B)).toBe(false);
  expect(p.isOwnerWithinQuota(A, 100)).toBe(true);
  expect(p.isOwnerWithinQuota(A, 101)).toBe(false);
  expect(p.isOwnerWithinQuota(B, 1)).toBe(false); // a connection for A can't write as B
  expect(rejected).toEqual([`connect:${B}`, `write:${A}`, `write:${B}`]);
});

test("allowlist file is re-read when it changes; missing file allows nobody", async () => {
  const dir = mkdtempSync(join(tmpdir(), "relay-test-"));
  const path = join(dir, "allowed-owners.txt");
  const allowed = createAllowlistFile(path);
  expect(allowed().size).toBe(0);
  writeFileSync(path, `${A}\n`);
  expect(allowed().has(A)).toBe(true);
  appendFileSync(path, `${B}\n`);
  expect(allowed().has(B)).toBe(true);
});

test("shortId hides most of the id", () => {
  expect(shortId(A)).toMatch(/^.{4}….{2}$/);
});
