import type { ShipmentCaseRef, ShipmentDetail } from '../api/types';

/**
 * What the shipping screen needs to keep working with no signal, kept in this browser's localStorage:
 *  - a snapshot of each shipment that is on its way, so a scanned box can be found and its contents shown;
 *  - a queue of receipts taken while offline, replayed in order once the connection returns.
 * The API treats a repeated receive as a no-op, so a replay that is sent twice cannot double receive.
 */
const SNAPSHOT_KEY = 'dims.offline.shipments.v1';
const QUEUE_KEY = 'dims.offline.queue.v1';
const MAX_SNAPSHOTS = 100;
export const QUEUE_CHANGED_EVENT = 'dims-offline-queue-changed';

interface Queued {
  id: string;
  drId: number;
  queuedAtUtc: string;
  /** pending = waiting to send; conflict = the server refused it and a person has to look. */
  status: 'pending' | 'conflict';
  error?: string;
}

export interface PendingReceive extends Queued {
  /** Receipts saved before there were other kinds of action have no kind. */
  kind?: 'receive';
  shipmentId: number;
  caseId: number;
  caseNumber: string;
  receivedItemIds: number[];
  note?: string;
}

export interface PendingIssue extends Queued {
  kind: 'issue';
  /** What the banner calls it, such as "LT-0001, LT-0002". */
  label: string;
  itemIds: number[];
  locationId: number;
  groupCode: string;
  activityCode?: string;
  positionCode?: string;
  staffId?: number;
  accessories?: string;
  itemAccessories?: Record<number, string[]>;
  comments?: string;
  /** Email the issue document to the person once the issue has been saved. */
  emailDocument?: boolean;
  /** The API answers a repeated request with what it did the first time, so a replay cannot issue twice. */
  requestId: string;
}

export interface PendingReturn extends Queued {
  kind: 'return';
  label: string;
  issueIds: number[];
  locationId: number;
  comments?: string;
}

export type PendingAction = PendingReceive | PendingIssue | PendingReturn;
export const isReceive = (a: PendingAction): a is PendingReceive => a.kind === undefined || a.kind === 'receive';

type Input<T> = Omit<T, 'id' | 'queuedAtUtc' | 'status'>;

type Snapshots = Record<string, ShipmentDetail>;
const snapKey = (drId: number, shipmentId: number) => `${drId}:${shipmentId}`;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: offline help is best effort, the online path is unaffected.
  }
}

// ---- Shipment snapshots ----

/** Remembers a shipment that is on its way (or partly received). Finished and unshipped ones are dropped. */
export function saveSnapshot(drId: number, detail: ShipmentDetail) {
  const all = read<Snapshots>(SNAPSHOT_KEY, {});
  const key = snapKey(drId, detail.shipment.id);
  const active = detail.shipment.status === 'InTransit' || detail.shipment.status === 'PartlyReceived';
  if (!active) delete all[key];
  else all[key] = detail;
  const keys = Object.keys(all);
  if (keys.length > MAX_SNAPSHOTS) for (const k of keys.slice(0, keys.length - MAX_SNAPSHOTS)) delete all[k];
  write(SNAPSHOT_KEY, all);
}

export function getSnapshot(drId: number, shipmentId: number): ShipmentDetail | null {
  return read<Snapshots>(SNAPSHOT_KEY, {})[snapKey(drId, shipmentId)] ?? null;
}

/** Finds the case a tracking number belongs to among the saved shipments. */
export function findSnapshotByTracking(drId: number, number: string): ShipmentCaseRef | null {
  const wanted = number.trim().toLowerCase();
  for (const [key, detail] of Object.entries(read<Snapshots>(SNAPSHOT_KEY, {}))) {
    if (!key.startsWith(`${drId}:`)) continue;
    const hit = detail.cases.find((c) => c.trackingNumber.toLowerCase() === wanted)
      ?? detail.cases.find((c) => c.caseItemNumber?.toLowerCase() === wanted && !c.isReceived);
    if (hit) return { shipmentId: detail.shipment.id, shipmentCaseId: hit.id, isReceived: hit.isReceived };
  }
  return null;
}

/** Marks a case received in the saved copy, so it shows as done on this device before the server has heard about it. */
function markReceivedLocally(entry: PendingReceive) {
  const all = read<Snapshots>(SNAPSHOT_KEY, {});
  const detail = all[snapKey(entry.drId, entry.shipmentId)];
  if (!detail) return;
  const arrived = new Set(entry.receivedItemIds);
  const cases = detail.cases.map((c) => (c.id !== entry.caseId ? c : {
    ...c,
    isReceived: true,
    receivingNote: entry.note?.trim() || `${arrived.size} of ${c.items.length} items arrived.`,
    items: c.items.map((i) => ({ ...i, isReceived: arrived.has(i.itemId) })),
  }));
  const receivedCaseCount = cases.filter((c) => c.isReceived).length;
  all[snapKey(entry.drId, entry.shipmentId)] = {
    shipment: { ...detail.shipment, receivedCaseCount, status: receivedCaseCount === cases.length ? 'Received' : 'PartlyReceived' },
    cases,
  };
  write(SNAPSHOT_KEY, all);
}

// ---- Action queue ----

export function getQueue(): PendingAction[] {
  return read<PendingAction[]>(QUEUE_KEY, []);
}

function saveQueue(queue: PendingAction[]) {
  write(QUEUE_KEY, queue);
  window.dispatchEvent(new Event(QUEUE_CHANGED_EVENT));
}

/** Takes a receipt while offline. A second receipt for the same case replaces the first one that has not been sent. */
export function enqueueReceive(input: Input<PendingReceive>): PendingReceive {
  const entry: PendingReceive = { ...input, id: crypto.randomUUID(), queuedAtUtc: new Date().toISOString(), status: 'pending' };
  const rest = getQueue().filter((q) => !(q.status === 'pending' && isReceive(q) && q.drId === entry.drId && q.caseId === entry.caseId));
  saveQueue([...rest, entry]);
  markReceivedLocally(entry);
  return entry;
}

/** Takes an issue or a return while offline. */
export function enqueueAction(input: Input<PendingIssue> | Input<PendingReturn>): void {
  const entry = { ...input, id: crypto.randomUUID(), queuedAtUtc: new Date().toISOString(), status: 'pending' } as PendingAction;
  saveQueue([...getQueue(), entry]);
}

export function dismissQueued(id: string) {
  saveQueue(getQueue().filter((q) => q.id !== id));
}

/** Cached lists subscribe to this so the banner updates when the queue changes. */
export function subscribeQueue(listener: () => void) {
  window.addEventListener(QUEUE_CHANGED_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(QUEUE_CHANGED_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}

/** A fixed reference while nothing has changed, as useSyncExternalStore requires. */
let lastRaw = '';
let lastValue: PendingAction[] = [];
export function getQueueSnapshot(): PendingAction[] {
  const raw = localStorage.getItem(QUEUE_KEY) ?? '';
  if (raw !== lastRaw) { lastRaw = raw; lastValue = getQueue(); }
  return lastValue;
}

export interface SyncResult { sent: number; conflicts: number; remaining: number }

const isNetworkError = (e: unknown) => !(e as { response?: unknown }).response;
const statusOf = (e: unknown) => (e as { response?: { status?: number } }).response?.status;

let syncing = false;

/**
 * Sends queued actions oldest first. Stops at the first one that can't reach the server (still offline, a server
 * error, or an expired sign-in) and keeps the rest. A receipt the server refuses (the case was changed meanwhile,
 * or this person lost access) is kept as a conflict with the server's reason instead of being retried forever.
 */
export async function syncQueue(send: (entry: PendingAction) => Promise<void>, describe: (e: unknown) => string): Promise<SyncResult> {
  if (syncing) return { sent: 0, conflicts: 0, remaining: getQueue().filter((q) => q.status === 'pending').length };
  syncing = true;
  let sent = 0;
  let conflicts = 0;
  try {
    for (const entry of getQueue().filter((q) => q.status === 'pending')) {
      try {
        await send(entry);
        saveQueue(getQueue().filter((q) => q.id !== entry.id));
        sent += 1;
      } catch (e) {
        const status = statusOf(e);
        if (isNetworkError(e) || status === 401 || (status !== undefined && status >= 500)) break;
        saveQueue(getQueue().map((q) => (q.id === entry.id ? { ...q, status: 'conflict', error: describe(e) } : q)));
        conflicts += 1;
      }
    }
  } finally {
    syncing = false;
  }
  return { sent, conflicts, remaining: getQueue().filter((q) => q.status === 'pending').length };
}

export const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
export { isNetworkError };
