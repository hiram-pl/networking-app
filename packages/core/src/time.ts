/** A moment in time as a Date, an ISO-8601 string, or epoch milliseconds. */
export type Instant = Date | string | number;

export const DAY_MS = 24 * 60 * 60 * 1000;

export const toMs = (instant: Instant): number => {
  const ms =
    instant instanceof Date
      ? instant.getTime()
      : typeof instant === "number"
        ? instant
        : Date.parse(instant);
  if (Number.isNaN(ms)) throw new RangeError(`Invalid instant: ${String(instant)}`);
  return ms;
};

/** Whole days elapsed from `from` to `to` (negative if `to` is earlier). */
export const daysBetween = (from: Instant, to: Instant): number =>
  Math.floor((toMs(to) - toMs(from)) / DAY_MS);

export const addDays = (instant: Instant, days: number): Date =>
  new Date(toMs(instant) + days * DAY_MS);

/** The latest of the given instants, ignoring null/undefined. */
export const latest = (
  ...instants: ReadonlyArray<Instant | null | undefined>
): number | null => {
  let max: number | null = null;
  for (const i of instants) {
    if (i == null) continue;
    const ms = toMs(i);
    if (max === null || ms > max) max = ms;
  }
  return max;
};
