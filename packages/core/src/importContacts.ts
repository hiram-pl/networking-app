/**
 * Parse contact lists you already have: a LinkedIn "Connections.csv" export,
 * any CSV with a header row, or vCards (.vcf) exported from a phone or Google.
 * Parsing happens on-device; nothing is uploaded.
 */

export interface ImportedContact {
  readonly name: string;
  readonly email: string | null;
  readonly phone: string | null;
  readonly company: string | null;
  readonly title: string | null;
  readonly city: string | null;
  readonly linkedinUrl: string | null;
  readonly websiteUrl: string | null;
  /** "MM-DD" or "YYYY-MM-DD". */
  readonly birthday: string | null;
}

/** RFC 4180-ish CSV: quoted fields, escaped quotes, newlines inside quotes. */
export const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
};

const norm = (h: string) => h.toLowerCase().replace(/[^a-z]/g, "");
const HEADERS: Record<keyof ImportedContact | "first" | "last", ReadonlyArray<string>> = {
  name: ["name", "fullname", "displayname", "contactname"],
  first: ["firstname", "givenname", "first"],
  last: ["lastname", "familyname", "surname", "last"],
  email: ["email", "emailaddress", "email1", "emailaddress1", "email1value", "primaryemail", "workemail"],
  phone: ["phone", "phonenumber", "mobile", "mobilephone", "phone1value", "phone1", "cell"],
  company: ["company", "organization", "organisation", "organizationname", "organization1name", "employer"],
  title: ["title", "position", "jobtitle", "organizationtitle", "organization1title", "role"],
  city: ["city", "location", "town", "address1city", "homecity", "businesscity"],
  linkedinUrl: ["linkedin", "linkedinurl", "linkedinprofile", "url", "profileurl"],
  websiteUrl: ["website", "websiteurl", "web", "homepage", "website1value"],
  birthday: ["birthday", "birthdate", "dateofbirth", "dob"],
};

const clean = (v: string | undefined): string | null => {
  const t = (v ?? "").trim();
  return t ? t : null;
};

/** Accepts "YYYY-MM-DD", "MM/DD/YYYY", "--MM-DD", "YYYYMMDD"; returns "YYYY-MM-DD" / "MM-DD" or null. */
export const normalizeBirthday = (raw: string | null): string | null => {
  if (!raw) return null;
  const t = raw.trim();
  let m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^--(\d{2})-?(\d{2})$/.exec(t);
  if (m) return `${m[1]}-${m[2]}`;
  m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(t);
  if (m) {
    const md = `${m[1]!.padStart(2, "0")}-${m[2]!.padStart(2, "0")}`;
    return m[3] ? `${m[3]}-${md}` : md;
  }
  return null;
};

const toUrl = (v: string | null): string | null => {
  if (!v) return null;
  const t = v.trim();
  if (/^https?:\/\//i.test(t)) return t;
  if (/^(www\.)?linkedin\.com\//i.test(t) || /^[\w-]+(\.[\w-]+)+\/?/.test(t)) return `https://${t}`;
  return null;
};

export const parseContactsCsv = (text: string): ImportedContact[] => {
  const rows = parseCsv(text);
  // LinkedIn's export starts with a few "Notes" lines before the real header.
  const headerIndex = rows.findIndex((r) => {
    const n = r.map(norm);
    return n.some((h) => HEADERS.name.includes(h) || HEADERS.first.includes(h)) || n.some((h) => HEADERS.email.includes(h));
  });
  if (headerIndex < 0) return [];
  const header = rows[headerIndex]!.map(norm);
  const col = (k: keyof typeof HEADERS) => header.findIndex((h) => HEADERS[k].includes(h));
  const idx = Object.fromEntries((Object.keys(HEADERS) as Array<keyof typeof HEADERS>).map((k) => [k, col(k)])) as Record<keyof typeof HEADERS, number>;
  const get = (r: string[], k: keyof typeof HEADERS) => (idx[k] >= 0 ? clean(r[idx[k]]) : null);
  const out: ImportedContact[] = [];
  for (const r of rows.slice(headerIndex + 1)) {
    const name = get(r, "name") ?? ([get(r, "first"), get(r, "last")].filter(Boolean).join(" ") || null);
    const email = get(r, "email");
    if (!name && !email) continue;
    const url = get(r, "linkedinUrl");
    const isLinkedIn = url != null && /linkedin\.com/i.test(url);
    out.push({
      name: name ?? email!,
      email,
      phone: get(r, "phone"),
      company: get(r, "company"),
      title: get(r, "title"),
      city: get(r, "city"),
      linkedinUrl: isLinkedIn ? toUrl(url) : null,
      websiteUrl: toUrl(get(r, "websiteUrl") ?? (!isLinkedIn ? url : null)),
      birthday: normalizeBirthday(get(r, "birthday")),
    });
  }
  return out;
};

/** vCard 2.1/3.0/4.0: unfolds lines, reads FN/N, EMAIL, TEL, ORG, TITLE, ADR, URL, BDAY. */
export const parseVCards = (text: string): ImportedContact[] => {
  const unfolded = text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "");
  const out: ImportedContact[] = [];
  for (const card of unfolded.split(/BEGIN:VCARD/i).slice(1)) {
    const props: Array<{ key: string; params: string; value: string }> = [];
    for (const line of card.split("\n")) {
      const m = /^(?:[\w-]+\.)?([A-Za-z-]+)((?:;[^:]*)?):(.*)$/.exec(line.trim());
      if (m) props.push({ key: m[1]!.toUpperCase(), params: m[2]!.toUpperCase(), value: m[3]!.replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\n/gi, " ").trim() });
    }
    const first = (k: string) => props.find((p) => p.key === k)?.value || null;
    const n = first("N")?.split(";") ?? [];
    const name = first("FN") ?? ([n[1], n[0]].filter(Boolean).join(" ") || null);
    const email = first("EMAIL");
    if (!name && !email) continue;
    const urls = props.filter((p) => p.key === "URL").map((p) => p.value);
    const linkedin = urls.find((u) => /linkedin\.com/i.test(u)) ?? null;
    const adr = first("ADR")?.split(";");
    out.push({
      name: name ?? email!,
      email,
      phone: first("TEL"),
      company: first("ORG")?.split(";")[0]?.trim() || null,
      title: first("TITLE"),
      city: adr?.[3]?.trim() || null,
      linkedinUrl: toUrl(linkedin),
      websiteUrl: toUrl(urls.find((u) => u !== linkedin) ?? null),
      birthday: normalizeBirthday(first("BDAY")),
    });
  }
  return out;
};

export const parseContactsFile = (fileName: string, text: string): ImportedContact[] =>
  /\.vcf$/i.test(fileName) || /^\s*BEGIN:VCARD/i.test(text) ? parseVCards(text) : parseContactsCsv(text);

const normName = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");

/** True if the imported person looks like someone you already have (same email, LinkedIn or name). */
export const isDuplicate = (
  c: ImportedContact,
  existing: ReadonlyArray<{ name: string; email?: string | null; linkedinUrl?: string | null }>,
): boolean =>
  existing.some(
    (e) =>
      (c.email != null && e.email != null && c.email.toLowerCase() === e.email.toLowerCase()) ||
      (c.linkedinUrl != null && e.linkedinUrl != null && c.linkedinUrl.replace(/\/$/, "").toLowerCase() === e.linkedinUrl.replace(/\/$/, "").toLowerCase()) ||
      normName(c.name) === normName(e.name),
  );
