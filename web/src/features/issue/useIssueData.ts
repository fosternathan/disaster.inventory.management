import { useEffect, useSyncExternalStore } from 'react';
import { getQueueSnapshot, isOffline, isReceive, subscribeQueue } from '../../offline/offlineStore';
import { useAuth } from '../../auth/AuthContext';
import { useInventory, useItemTypes, useLocations } from '../equipment/equipment.api';
import { useGap, useIssues, useStaff } from './issue.api';
import { readIssueData, saveIssueData, type IssueData } from './issueCache';

/**
 * The lists the screen works from: live when there is a connection, otherwise the copy saved on this device. Items and records
 * with an issue or return still waiting to be sent are marked, so they cannot be issued or returned a second time.
 */
export function useIssueData(drId: number) {
  // The center's staff also issue from, and take back at, the warehouse.
  const role = useAuth().user?.role;
  const center = role === 'Admin' || role === 'FullAccess' || role === 'Logistics';
  // Every item, not only what is in stock, so a scanned number can be explained.
  const items = useInventory(drId, { includeWarehouse: true });
  const issues = useIssues(drId);
  const people = useStaff(drId);
  const locations = useLocations(drId);
  const types = useItemTypes();
  const gap = useGap(drId);
  const queue = useSyncExternalStore(subscribeQueue, getQueueSnapshot);
  const live: Partial<IssueData> = {
    items: items.data, records: issues.data, people: people.data, locations: locations.data, types: types.data, gap: gap.data,
  };
  useEffect(() => {
    saveIssueData(drId, live);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- save when a list changes, not on every render
  }, [drId, items.data, issues.data, people.data, locations.data, types.data, gap.data]);

  const saved = readIssueData(drId);
  const waiting = queue.filter((q) => q.status === 'pending' && q.drId === drId && !isReceive(q));
  const waitingItems = new Set(waiting.flatMap((q) => (!isReceive(q) && q.kind === 'issue' ? q.itemIds : [])));
  const waitingReturns = new Set(waiting.flatMap((q) => (!isReceive(q) && q.kind === 'return' ? q.issueIds : [])));

  const allItems = items.data ?? saved.items ?? [];
  const records = issues.data ?? saved.records ?? [];

  /** The newest items and issue records the server has, to check a number just entered; the copy in hand with no signal. */
  const lookUp = async () => {
    if (isOffline()) return { allItems, records, recordsLoaded: false };
    const [i, r] = await Promise.all([items.refetch({ cancelRefetch: false }), issues.refetch({ cancelRefetch: false })]);
    return { allItems: i.data ?? allItems, records: r.data ?? records, recordsLoaded: !!r.data };
  };

  return {
    allItems,
    items: allItems.filter((i) => i.status === 'InStock' && i.isActive),
    records,
    /** The issue records are the server's, not still loading or a copy saved earlier. */
    recordsLoaded: !!issues.data,
    /** There are issue records to go by, if only a saved copy. */
    recordsKnown: !!(issues.data ?? saved.records),
    lookUp,
    people: people.data ?? saved.people ?? [],
    locations: (locations.data ?? saved.locations ?? []).filter((l) => !l.dateClosed && (center || !l.isLogisticsCenter)),
    center,
    warehouses: (locations.data ?? saved.locations ?? []).filter((l) => l.isLogisticsCenter && !l.dateClosed),
    types: types.data ?? saved.types ?? [],
    gap: gap.data ?? saved.gap ?? { groups: [], activities: [], positions: [], combinations: [] },
    waitingItems,
    waitingReturns,
    isLoading: issues.isLoading,
    isError: issues.isError && !saved.records,
    updatedAt: issues.dataUpdatedAt,
    isFetching: issues.isFetching,
  };
}

export type IssueScreenData = ReturnType<typeof useIssueData>;
