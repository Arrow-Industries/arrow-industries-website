/**
 * Is this a program filling in every box, rather than a person?
 *
 * The honeypot misses the ones that skip hidden fields. Two "enquiries" got
 * through with a web address as the name and the same text in the contact and
 * timeframe boxes, and sat in the lead list as people to call back.
 *
 * Kept narrow, because the sender is told it worked either way: a link where a
 * name goes, or one identical piece of text in three boxes that ask for
 * different things. A person does neither.
 */
export function isFormFiller(name: string, otherFields: readonly string[]): boolean {
  if (/https?:|:\/\/|\bwww\./i.test(name)) return true;
  const seen = new Map<string, number>();
  for (const v of [name, ...otherFields]) {
    const text = v.trim().toLowerCase();
    // Short answers repeat honestly: "n/a", "none", "ASAP".
    if (text.length < 8) continue;
    const n = (seen.get(text) ?? 0) + 1;
    if (n >= 3) return true;
    seen.set(text, n);
  }
  return false;
}
