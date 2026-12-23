import { useEffect, useState } from 'react';
import { apiClient } from '../api/client';
import { isReceive, type PendingAction } from './offlineStore';

export function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

/** Sends one queued action. `warn` reports what went wrong after it was saved, which must not count as not saved. */
export const sendQueued = async (e: PendingAction, warn: (message: string) => void = () => {}) => {
  const base = `/disaster-responses/${e.drId}`;
  if (isReceive(e)) {
    await apiClient.post(`${base}/shipments/${e.shipmentId}/cases/${e.caseId}/receive`, { receivedItemIds: e.receivedItemIds, note: e.note });
  } else if (e.kind === 'issue') {
    const { itemIds, locationId, groupCode, activityCode, positionCode, staffId, accessories, itemAccessories, comments, requestId } = e;
    const saved = await apiClient.post<{ id: number }[]>(`${base}/issues`, { itemIds, locationId, groupCode, activityCode, positionCode, staffId, accessories, itemAccessories, comments, requestId });
    if (e.emailDocument) {
      try {
        await apiClient.post(`${base}/issues/${saved.data[0].id}/document/email`, null, { params: { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } });
      } catch {
        warn(`${e.label} was issued, but the document could not be emailed. Send it from the item's row on Issue and Return.`);
      }
    }
  } else {
    await apiClient.post(`${base}/issues/return`, { issueIds: e.issueIds, locationId: e.locationId, comments: e.comments });
  }
};
