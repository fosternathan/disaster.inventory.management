/**
 * Shipping labels encode more than the tracking number the carrier shows, so a scan can read as a longer number.
 * Returns what to try, most likely first: the scan as read, then the usual tracking numbers inside it.
 */
export function trackingCandidates(raw: string): string[] {
  const scan = raw.replace(/[\s-]/g, '');
  if (!scan) return [];
  const out: string[] = [];
  const add = (v: string) => { if (v && !out.includes(v)) out.push(v); };
  // Exactly as scanned (only trimmed) first, since some tracking numbers do contain dashes.
  add(raw.trim());
  add(scan);
  // USPS labels start with 420 and the destination ZIP (5 or 9 digits) before the tracking number.
  const usps = /^420(?:\d{9}|\d{5})(\d{20,22})$/.exec(scan);
  if (usps) add(usps[1]);
  if (/^\d{30,34}$/.test(scan)) { add(scan.slice(-12)); add(scan.slice(-15)); add(scan.slice(-22)); }
  if (/^\]C1/i.test(raw.trim())) add(scan.slice(3));
  return out;
}
