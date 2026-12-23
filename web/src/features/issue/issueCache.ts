import type { Gap, InventoryItem, IssueRecord, ItemType, Location, StaffPerson } from '../../api/types';

/** What Issue and Return needs to keep working with no signal, kept in this browser's localStorage, one copy per DR. */
export interface IssueData {
  items: InventoryItem[];
  records: IssueRecord[];
  people: StaffPerson[];
  locations: Location[];
  types: ItemType[];
  gap: Gap;
}

const key = (drId: number) => `dims.offline.issue.v1.${drId}`;

export function readIssueData(drId: number): Partial<IssueData> {
  try {
    return JSON.parse(localStorage.getItem(key(drId)) ?? '{}') as Partial<IssueData>;
  } catch {
    return {};
  }
}

/** Saves only what has loaded (an empty list included), over what was saved before. People are kept without their email and phone. */
export function saveIssueData(drId: number, data: Partial<IssueData>) {
  const loaded = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)) as Partial<IssueData>;
  if (loaded.people) loaded.people = loaded.people.map((p) => ({ ...p, hasEmail: p.hasEmail || !!p.email, email: '', phone: '' }));
  // Only what can still be acted on is worth keeping: items on the shelf and equipment that is out.
  if (loaded.items) loaded.items = loaded.items.filter((i) => i.status === 'InStock');
  if (loaded.records) loaded.records = loaded.records.filter((r) => !r.returnedAtUtc).map((r) => ({ ...r, staffEmail: '' }));
  try {
    localStorage.setItem(key(drId), JSON.stringify({ ...readIssueData(drId), ...loaded }));
  } catch {
    // Storage full or blocked: offline help is best effort, the online path is unaffected.
  }
}
