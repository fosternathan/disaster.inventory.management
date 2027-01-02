import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { getErrorMessage } from '../../api/errors';
import type { ItemType } from '../../api/types';
import { AccessoryFields } from './AccessoryFields';
import { useSetItemTypeAccessories } from './equipment.api';
import { useAccessoryPick } from './useAccessoryPick';

/** Which accessories a new item of a type starts with. */
export function DefaultAccessoriesDialog({ type, onClose }: { type: ItemType; onClose: () => void }) {
  const save = useSetItemTypeAccessories();
  const pick = useAccessoryPick(type.defaultAccessories);
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ width: 'min(880px, 95vw)', maxWidth: 'min(880px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>{`${type.name}: default accessories`}</ThemedDialogTitle>
          <DialogContent className="form-grid">
            {save.isError && <MessageBar intent="error" layout="multiline" className="full"><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
            <span className="full">{type.description}. Each new item of this type starts with these, and can then be changed by itself. Items you already have stay as they are.</span>
            <AccessoryFields pick={pick} label="Default accessories" hint="Tick what usually goes with it, or none." />
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={save.isPending} onClick={() => save.mutate({ id: type.id, accessories: pick.chosen }, { onSuccess: onClose })}>Save</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
