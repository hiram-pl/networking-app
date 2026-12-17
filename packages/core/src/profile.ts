/** The parts of a profile a manual re-check confirms. */
export interface ProfileSnapshot {
  readonly title: string | null;
  readonly company: string | null;
  readonly city: string | null;
}

export type ProfileChangeKind = "jobChange" | "titleChange" | "cityChange";

export interface ProfileChange {
  readonly kind: ProfileChangeKind;
  readonly from: string | null;
  readonly to: string | null;
}

const norm = (s: string | null | undefined): string => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/**
 * What changed between what you had on file and what you saw at a re-check.
 * A new company is a job change (and subsumes a title change at the same time);
 * a new title at the same company is a promotion or role change. Filling in a
 * field you didn't have before is not a change.
 */
export const detectProfileChanges = (
  before: ProfileSnapshot,
  after: ProfileSnapshot,
): ProfileChange[] => {
  const changes: ProfileChange[] = [];
  const changed = (a: string | null, b: string | null) => norm(a) !== "" && norm(a) !== norm(b);

  if (changed(before.company, after.company))
    changes.push({ kind: "jobChange", from: before.company, to: after.company });
  else if (changed(before.title, after.title))
    changes.push({ kind: "titleChange", from: before.title, to: after.title });

  if (changed(before.city, after.city))
    changes.push({ kind: "cityChange", from: before.city, to: after.city });

  return changes;
};

/** A starting point for a congrats note: short, specific, no ask. */
export const congratsDraft = (firstName: string, change: ProfileChange): string => {
  switch (change.kind) {
    case "jobChange":
      return change.to
        ? `Hi ${firstName}, just saw you joined ${change.to}. Congratulations! Excited for you.`
        : `Hi ${firstName}, saw you're moving on to something new. Congrats, and I'd love to hear what's next.`;
    case "titleChange":
      return `Hi ${firstName}, congrats on the new role${change.to ? ` as ${change.to}` : ""}! Well deserved.`;
    case "cityChange":
      return `Hi ${firstName}, saw you're in ${change.to ?? "a new city"} now. Hope the move went well!`;
  }
};

export const firstNameOf = (name: string): string => name.trim().split(/\s+/)[0] ?? name;
