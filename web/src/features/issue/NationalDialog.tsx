import { useState } from 'react';
import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, MessageBar, MessageBarBody, Option } from '@fluentui/react-components';
import { Dropdown } from '../../components/Dropdown';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { getErrorMessage } from '../../api/errors';
import type { IssueRecord, Location } from '../../api/types';
import { useMoveToNational } from './issue.api';

/** Confirms handing one issued item to Logistics Fulfillment, choosing the warehouse it will come back to. */
export function NationalDialog({ drId, record, warehouses, onClose }: { drId: number; record: IssueRecord; warehouses: Location[]; onClose: () => void }) {
  const save = useMoveToNational(drId);
  const [chosen, setChosen] = useState<number | null>(null);
  const warehouseId = chosen ?? warehouses[0]?.id ?? null;
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 'min(520px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>{`Move ${record.itemNumber} to national control?`}</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {save.isError && <MessageBar intent="error" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
            <span>{`${record.staffName || 'The holder'} keeps it. It leaves this DR's inventory and is returned to the warehouse.`}</span>
            <Field label="Warehouse">
              <Dropdown value={warehouses.find((w) => w.id === warehouseId)?.name ?? ''} selectedOptions={warehouseId ? [String(warehouseId)] : []} onOptionSelect={(_, d) => setChosen(Number(d.optionValue) || null)}>
                {warehouses.map((w) => <Option key={w.id} value={String(w.id)} text={w.name}>{w.name}</Option>)}
              </Dropdown>
            </Field>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={!warehouseId || save.isPending} onClick={() => save.mutate({ issueIds: [record.id], locationId: warehouseId! }, { onSuccess: onClose })}>Move it</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
