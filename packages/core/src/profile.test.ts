import { describe, expect, test } from "vitest";
import { congratsDraft, detectProfileChanges, firstNameOf } from "./profile.ts";

const before = { title: "PM", company: "Acme", city: "San Francisco" };

describe("detectProfileChanges", () => {
  test("no change, including case and whitespace differences", () => {
    expect(detectProfileChanges(before, { title: "pm ", company: "ACME", city: "san  francisco" })).toEqual([]);
  });

  test("new company is a job change and subsumes the title change", () => {
    expect(detectProfileChanges(before, { title: "Head of Product", company: "Globex", city: "San Francisco" })).toEqual([
      { kind: "jobChange", from: "Acme", to: "Globex" },
    ]);
  });

  test("new title at the same company", () => {
    expect(detectProfileChanges(before, { ...before, title: "Senior PM" })).toEqual([
      { kind: "titleChange", from: "PM", to: "Senior PM" },
    ]);
  });

  test("city change alongside a job change", () => {
    expect(detectProfileChanges(before, { title: "PM", company: "Initech", city: "New York" })).toEqual([
      { kind: "jobChange", from: "Acme", to: "Initech" },
      { kind: "cityChange", from: "San Francisco", to: "New York" },
    ]);
  });

  test("filling in a blank is not a change; clearing a known value is", () => {
    expect(detectProfileChanges({ title: null, company: null, city: null }, before)).toEqual([]);
    expect(detectProfileChanges(before, { ...before, company: null })).toEqual([
      { kind: "jobChange", from: "Acme", to: null },
    ]);
  });
});

test("congratsDraft mentions the specifics", () => {
  expect(congratsDraft("Ada", { kind: "jobChange", from: "Acme", to: "Globex" })).toContain("joined Globex");
  expect(congratsDraft("Ada", { kind: "titleChange", from: "PM", to: "VP" })).toContain("as VP");
  expect(congratsDraft("Ada", { kind: "cityChange", from: "SF", to: "NYC" })).toContain("in NYC");
  expect(firstNameOf("  Ada   Lovelace ")).toBe("Ada");
});
