import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Button, MessageBar, MessageBarActions, MessageBarBody, MessageBarTitle } from '@fluentui/react-components';
import { useQueryClient } from '@tanstack/react-query';
import { getErrorMessage } from '../api/errors';
import { dismissQueued, getQueueSnapshot, isReceive, subscribeQueue, syncQueue, type PendingAction } from './offlineStore';
import { sendQueued, useOnline } from './useOnline';

const SYNCED_KEYS = ['shipments', 'inventory', 'locations', 'counts', 'issues'];

const nameOf = (a: PendingAction) => (isReceive(a) ? a.caseNumber : `${a.kind} of ${a.label}`);
const nounFor = (actions: PendingAction[]) => (actions.every(isReceive) ? 'receipt' : 'action');

const RETRY_MS = 30_000;

/**
 * Shows when the device is offline and what is waiting to be sent, and sends what was queued when the connection returns
 * (and every 30 seconds while any are waiting, in case the browser's online signal is wrong).
 */
export function OfflineStatus() {
  const online = useOnline();
  const queue = useSyncExternalStore(subscribeQueue, getQueueSnapshot);
  const queryClient = useQueryClient();
  const pending = queue.filter((q) => q.status === 'pending');
  const conflicts = queue.filter((q) => q.status === 'conflict');
  const [justSent, setJustSent] = useState(0);
  const [sentNoun, setSentNoun] = useState('receipt');
  const [warnings, setWarnings] = useState<string[]>([]);

  const sync = useCallback(async () => {
    const noun = nounFor(getQueueSnapshot().filter((q) => q.status === 'pending'));
    const result = await syncQueue((e) => sendQueued(e, (message) => setWarnings((w) => [...w, message])), (e) => getErrorMessage(e, 'The server refused this.'));
    if (result.sent > 0) {
      setSentNoun(noun);
      setJustSent((n) => n + result.sent);
      await Promise.all(SYNCED_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
    }
  }, [queryClient]);

  useEffect(() => {
    if (!online || pending.length === 0) return;
    void sync();
    const timer = window.setInterval(() => void sync(), RETRY_MS);
    return () => window.clearInterval(timer);
  }, [online, pending.length, sync]);

  if (online && pending.length === 0 && conflicts.length === 0 && justSent === 0 && warnings.length === 0) return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 }}>
      {!online && (
        <MessageBar intent="warning">
          <MessageBarBody>
            <MessageBarTitle>You're offline.</MessageBarTitle>
            Shipments you scanned or opened earlier can still be received, and equipment can be issued and returned. These are saved on this device and sent when the connection returns.
          </MessageBarBody>
        </MessageBar>
      )}
      {pending.length > 0 && (
        <MessageBar intent="info">
          <MessageBarBody>{pending.length} {nounFor(pending)}{pending.length === 1 ? '' : 's'} waiting to send: {pending.map(nameOf).join(', ')}.</MessageBarBody>
          {online && <MessageBarActions><Button size="small" onClick={() => void sync()}>Send now</Button></MessageBarActions>}
        </MessageBar>
      )}
      {online && justSent > 0 && pending.length === 0 && (
        <MessageBar intent="success">
          <MessageBarBody>{justSent} saved {sentNoun}{justSent === 1 ? ' was' : 's were'} sent.</MessageBarBody>
          <MessageBarActions><Button size="small" onClick={() => setJustSent(0)}>OK</Button></MessageBarActions>
        </MessageBar>
      )}
      {warnings.map((message) => (
        <MessageBar key={message} intent="warning" layout="multiline">
          <MessageBarBody>{message}</MessageBarBody>
          <MessageBarActions><Button size="small" onClick={() => setWarnings((w) => w.filter((m) => m !== message))}>OK</Button></MessageBarActions>
        </MessageBar>
      ))}
      {conflicts.map((c) => (
        <MessageBar key={c.id} intent="error">
          <MessageBarBody>
            <MessageBarTitle>{isReceive(c) ? `Case ${c.caseNumber} was not received.` : `The ${nameOf(c)} was not saved.`}</MessageBarTitle>
            {c.error} {isReceive(c) ? 'Open the shipment and check what is on the shelf, then receive it again if needed.' : 'Check the item on Issue and Return, then do it again if needed.'}
          </MessageBarBody>
          <MessageBarActions><Button size="small" onClick={() => dismissQueued(c.id)}>Dismiss</Button></MessageBarActions>
        </MessageBar>
      ))}
    </div>
  );
}
