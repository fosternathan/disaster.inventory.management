import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, MessageBar, MessageBarBody, Spinner } from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import type { InventoryItem } from '../../api/types';
import { useItemHistory } from './equipment.api';

/** Everything recorded about one item, newest first, across every Disaster Response it has been on. */
export function ItemHistoryDialog({ item, onClose }: { item: InventoryItem; onClose: () => void }) {
  const { data, isLoading, isError } = useItemHistory(item.disasterResponseId, item.id);
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ width: 'min(640px, 95vw)', maxWidth: 'min(640px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>History of {item.itemNumber}</ThemedDialogTitle>
          <DialogContent>
            {item.maintenanceNote && <p><strong>Current maintenance issue:</strong> {item.maintenanceNote}</p>}
            {isLoading && <Spinner label="Loading history..." />}
            {isError && <MessageBar intent="error"><MessageBarBody>Couldn't load the history.</MessageBarBody></MessageBar>}
            {data?.length === 0 && <span>Nothing is recorded yet.</span>}
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {(data ?? []).map((e, i) => (
                <li key={i} style={{ padding: '8px 0', borderTop: i ? '1px solid var(--colorNeutralStroke2)' : undefined, overflowWrap: 'anywhere' }}>
                  <strong>{e.what}</strong>
                  {e.drNumber && <span> on DR {e.drNumber}</span>}
                  {e.details && <div>{e.details}</div>}
                  <div style={{ color: 'var(--colorNeutralForeground3)' }}>{new Date(e.atUtc).toLocaleString()}{e.by && ` by ${e.by}`}</div>
                </li>
              ))}
            </ul>
          </DialogContent>
          <DialogActions><Button appearance="primary" onClick={onClose}>Done</Button></DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
