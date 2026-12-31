export interface Orderable { id: number; name: string; sortOrder: number; isActive: boolean }

export const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });

/** The order the app shows a list in: by sort order, then by name. */
export const inOrder = <T extends Orderable>(values: T[]) => [...values].sort((a, b) => a.sortOrder - b.sortOrder || byName(a, b));

/** The list with one value taken out and put back at another place. A place outside the list changes nothing. */
export function moved<T>(values: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= values.length || to >= values.length) return values;
  const next = [...values];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** The sort order that puts a new value at the end of its list. */
export const nextOrder = (values: Orderable[]) => Math.max(0, ...values.map((v) => v.sortOrder)) + 10;
