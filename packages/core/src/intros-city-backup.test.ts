// Fictional people only.
import { describe, expect, test } from "vitest";
import { BackupError, decryptBackup, encryptBackup } from "./backup.ts";
import { coffeeInviteDraft, normalizeCity, peopleInCity, sameCity } from "./city.ts";
import { introDrafts, pairKey, suggestIntros } from "./intros.ts";
import { addDays } from "./time.ts";

const NOW = new Date(2026, 11, 17, 12);

describe("intro suggestions", () => {
  const people = [
    { id: "noor", name: "Noor Haddad", title: "Founder", company: "Brightloop", currentCloseness: 4 },
    { id: "sam", name: "Sam Ortiz", title: "Head of Design", company: "Acme", expertise: "design, hiring", currentCloseness: 3 },
    { id: "ada", name: "Ada Quill", title: "Engineer", expertise: "rust", adviceTopics: ["fundraising"], currentCloseness: 2 },
  ];
  const needs = [
    { contactId: "noor", text: "Hiring a founding designer", tags: "design, hiring" },
    { contactId: "noor", text: "Advice on fundraising from angels" },
    { contactId: "sam", text: "Learning Rust" },
  ];

  test("matches needs to others' expertise and advice topics; one suggestion per pair; strongest first", () => {
    const s = suggestIntros({ people, needs });
    expect(s.map((x) => `${x.neederId}->${x.helperId}`)).toEqual(["noor->sam", "noor->ada", "sam->ada"]);
    expect(s[0]!.topic).toBe("design, hiring");
    expect(s[1]!.topic).toBe("fundraising");
  });

  test("excludes pairs already handled, in either order", () => {
    const s = suggestIntros({ people, needs, exclude: new Set([pairKey("sam", "noor")]) });
    expect(s.some((x) => x.helperId === "sam" && x.neederId === "noor")).toBe(false);
  });

  test("double opt-in drafts", () => {
    const d = introDrafts(people[0]!, people[1]!, "Hiring a founding designer.", "design, hiring");
    expect(d.toHelper.body).toContain("Would you be open to an intro to Noor Haddad (Founder at Brightloop)? Noor is hiring a founding designer");
    expect(d.toNeeder.body).toContain("You mentioned you're hiring a founding designer. I know Sam Ortiz (Head of Design at Acme)");
    expect(d.intro.subject).toBe("Intro: Noor <> Sam");
  });
});

describe("city mode", () => {
  test("normalizes cities and aliases", () => {
    expect(normalizeCity("San Francisco, CA")).toBe("san francisco");
    expect(sameCity("SF", "san francisco")).toBe(true);
    expect(sameCity("NYC", "New York, NY")).toBe(true);
    expect(sameCity("São Paulo", "Sao Paulo")).toBe(true);
    expect(sameCity("Portland, OR", "Portland, ME")).toBe(true); // same name; good enough
    expect(sameCity("Paris", "London")).toBe(false);
    expect(sameCity("", "")).toBe(false);
  });

  test("orders by closeness goal, then longest since you saw them", () => {
    const m = peopleInCity(
      [
        { id: "a", city: "Lisbon", desiredCloseness: 3, lastInteractionAt: addDays(NOW, -10) },
        { id: "b", city: "lisbon, portugal", desiredCloseness: 3, lastInteractionAt: addDays(NOW, -200) },
        { id: "c", city: "Lisbon", desiredCloseness: 5, lastInteractionAt: null },
        { id: "d", city: "Porto", desiredCloseness: 5 },
        { id: "e", city: "Lisbon", desiredCloseness: 3, lastInteractionAt: null },
      ],
      "Lisbon",
      NOW,
    );
    expect(m.map((x) => x.person.id)).toEqual(["c", "b", "a", "e"]);
    expect(m[1]!.daysSince).toBe(200);
  });

  test("coffee invite", () => {
    expect(coffeeInviteDraft({ name: "Noor Haddad", city: "Lisbon", when: "Mar 3–6" }).body).toBe(
      "Hi Noor,\n\nI'll be in Lisbon Mar 3–6. Would you be up for a coffee? Happy to come to wherever is easiest for you.\n\nBest,",
    );
  });
});

describe("encrypted backup", () => {
  const payload = { contact: [{ id: "x", name: "Noor Haddad", notes: "ünïcode ✓".repeat(100) }] };

  test("round-trips, and the file doesn't contain the plaintext", async () => {
    const file = await encryptBackup(payload, "correct horse battery", { iterations: 1000 });
    expect(file).not.toContain("Noor");
    expect(JSON.parse(file)).toMatchObject({ format: "networking-app-backup", version: 1, kdf: { iterations: 1000 } });
    expect(await decryptBackup(file, "correct horse battery")).toEqual(payload);
  });

  test("wrong passphrase, tampering, junk and weak passphrases fail clearly", async () => {
    const file = await encryptBackup(payload, "correct horse battery", { iterations: 1000 });
    await expect(decryptBackup(file, "wrong horse battery")).rejects.toMatchObject({ reason: "wrongPassphrase" });
    const env = JSON.parse(file);
    env.data = env.data.slice(0, -8) + "AAAAAAA=";
    await expect(decryptBackup(JSON.stringify(env), "correct horse battery")).rejects.toMatchObject({ reason: "wrongPassphrase" });
    await expect(decryptBackup("hello", "x")).rejects.toBeInstanceOf(BackupError);
    await expect(decryptBackup(JSON.stringify({ ...env, version: 99 }), "x")).rejects.toMatchObject({ reason: "unsupportedVersion" });
    await expect(encryptBackup(payload, "short")).rejects.toMatchObject({ reason: "weakPassphrase" });
  });
});
