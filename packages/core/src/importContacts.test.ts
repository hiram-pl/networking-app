// Fictional people only.
import { describe, expect, test } from "vitest";
import { isDuplicate, normalizeBirthday, parseContactsFile, parseCsv } from "./importContacts.ts";

describe("CSV", () => {
  test("quotes, escaped quotes, commas and newlines in fields", () => {
    expect(parseCsv('a,"b, c","say ""hi""\nthere"\r\n1,2,3\n')).toEqual([
      ["a", "b, c", 'say "hi"\nthere'],
      ["1", "2", "3"],
    ]);
  });

  test("LinkedIn Connections.csv, with its notes preamble", () => {
    const csv = `Notes:
"When exporting your connection data, you may notice that some of the email addresses are missing."

First Name,Last Name,URL,Email Address,Company,Position,Connected On
Noor,Haddad,https://www.linkedin.com/in/noor-example,,Brightloop,Head of Design,03 Feb 2025
Sam,Ortiz,https://www.linkedin.com/in/sam-example,sam@example.com,"Acme, Inc.",CTO,10 Jan 2024
`;
    expect(parseContactsFile("Connections.csv", csv)).toEqual([
      { name: "Noor Haddad", email: null, phone: null, company: "Brightloop", title: "Head of Design", city: null, linkedinUrl: "https://www.linkedin.com/in/noor-example", websiteUrl: null, birthday: null },
      { name: "Sam Ortiz", email: "sam@example.com", phone: null, company: "Acme, Inc.", title: "CTO", city: null, linkedinUrl: "https://www.linkedin.com/in/sam-example", websiteUrl: null, birthday: null },
    ]);
  });

  test("generic CSV with other header names", () => {
    const csv = "Full Name,E-mail,Mobile,Organization,Job Title,Location,Website,Birthday\nAda Quill,ada@example.org,+1 555 0100,Quill Labs,Founder,Lisbon,quill.example,07/04\n";
    expect(parseContactsFile("people.csv", csv)[0]).toEqual({
      name: "Ada Quill", email: "ada@example.org", phone: "+1 555 0100", company: "Quill Labs", title: "Founder", city: "Lisbon",
      linkedinUrl: null, websiteUrl: "https://quill.example", birthday: "07-04",
    });
  });
});

describe("vCard", () => {
  test("reads common fields, folded lines and N when FN is missing", () => {
    const vcf = `BEGIN:VCARD
VERSION:3.0
FN:Ada Quill
ORG:Quill Labs;Research
TITLE:Founder
EMAIL;TYPE=INTERNET:ada@example.org
TEL;TYPE=CELL:+1 555 0100
ADR;TYPE=WORK:;;1 Main St;Lisbon;;;Portugal
URL:https://www.linkedin.com/in/ada-
 example
URL:https://quill.example
BDAY:1990-07-04
END:VCARD
BEGIN:VCARD
VERSION:3.0
N:Ortiz;Sam;;;
END:VCARD`;
    const [a, b] = parseContactsFile("contacts.vcf", vcf);
    expect(a).toEqual({
      name: "Ada Quill", email: "ada@example.org", phone: "+1 555 0100", company: "Quill Labs", title: "Founder", city: "Lisbon",
      linkedinUrl: "https://www.linkedin.com/in/ada-example", websiteUrl: "https://quill.example", birthday: "1990-07-04",
    });
    expect(b?.name).toBe("Sam Ortiz");
  });
});

test("birthdays and duplicates", () => {
  expect(normalizeBirthday("--07-04")).toBe("07-04");
  expect(normalizeBirthday("19900704")).toBe("1990-07-04");
  expect(normalizeBirthday("July 4")).toBeNull();
  const existing = [{ name: "Ada  Quill" }, { name: "X", email: "SAM@example.com" }];
  const base = { email: null, phone: null, company: null, title: null, city: null, linkedinUrl: null, websiteUrl: null, birthday: null };
  expect(isDuplicate({ ...base, name: "ada quill" }, existing)).toBe(true);
  expect(isDuplicate({ ...base, name: "Sam", email: "sam@example.com" }, existing)).toBe(true);
  expect(isDuplicate({ ...base, name: "Noor" }, existing)).toBe(false);
});
