import type { InventoryItem, IssueRecord } from '../../api/types';
import { matchesNumber } from './issueHelpers';

export type Lookup = { item: InventoryItem; problem?: undefined } | { item?: undefined; problem: string };

const status: Record<string, string> = { Issued: 'already issued', InTransit: 'on a shipment that has not been received', ReturnedToVendor: 'returned to its vendor' };

/** Looks up a scanned or typed number and says whether it can be issued, and if not, who has it or why. */
export function lookUpForIssue(number: string, data: { allItems: InventoryItem[]; records: IssueRecord[]; waitingItems: Set<number>; offline: boolean }): Lookup {
  const text = number.trim();
  const out = data.records.find((r) => !r.returnedAtUtc && matchesNumber(r, text));
  if (out) {
    const to = out.staffName ? ` to ${out.staffName}${out.memberNumber ? ` (${out.memberNumber})` : ''}` : '';
    return { problem: `${out.itemNumber} is already assigned: issued${to} at ${out.locationName} on ${new Date(out.issuedAtUtc).toLocaleDateString()}. Return it before issuing it again.` };
  }
  const item = data.allItems.find((i) => matchesNumber(i, text));
  if (!item) {
    return { problem: data.offline ? `${text} is not in the copy of stock saved on this device.` : `There is no item with the number ${text} in this Disaster Response.` };
  }
  if (data.waitingItems.has(item.id)) return { problem: `${item.itemNumber} is already assigned: its issue is waiting to be sent from this device.` };
  if (item.status !== 'InStock') return { problem: `${item.itemNumber} is ${status[item.status] ?? 'not in stock'}, so it cannot be issued.` };
  if (!item.isActive) return { problem: `${item.itemNumber} is inactive, so it cannot be issued.` };
  if (item.canModify === false) return { problem: `${item.itemNumber} is in a warehouse you cannot issue from.` };
  if (item.parentCaseId) return { problem: `${item.itemNumber} is in case ${item.parentCaseNumber ?? ''}. Open the case from Inventory to take it out before issuing it.` };
  return { item };
}
