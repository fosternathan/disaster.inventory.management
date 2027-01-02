import { Button, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Tooltip } from '@fluentui/react-components';
import { ArchiveRegular, ArrowRedoRegular, ArrowUndoRegular, EditRegular, LockClosedRegular, MoreHorizontalRegular, OpenRegular } from '@fluentui/react-icons';
import type { InventoryItem } from '../../api/types';

interface Props {
  item: InventoryItem;
  canChange: boolean;
  busy: boolean;
  onOpenCase: () => void;
  onEdit: () => void;
  onMove: () => void;
  onSetActive: (active: boolean) => void;
}

/** The buttons of a row in the Inventory list: opening a case and editing at hand, the rest under More. */
export function ItemRowActions({ item: i, canChange, busy, onOpenCase, onEdit, onMove, onSetActive }: Props) {
  const mayEdit = i.canModify !== false && i.canRetire !== false;
  const mayMove = i.status === 'InStock' && !i.parentCaseId;
  return (
    <div style={{ display: 'flex', gap: 4 }}>
      {i.isCase && (
        <Tooltip content={`Open case ${i.itemNumber}`} relationship="label"><Button appearance="subtle" icon={<OpenRegular />} onClick={onOpenCase} /></Tooltip>
      )}
      {canChange && mayEdit && (
        <Tooltip content={`Edit ${i.itemNumber}`} relationship="label"><Button appearance="subtle" icon={<EditRegular />} onClick={onEdit} /></Tooltip>
      )}
      {canChange && !mayEdit && (
        <Tooltip content={i.canModify === false
          ? 'This item is in a warehouse: only Logistics Fulfillment staff, Full Access or an Admin can edit or retire it.'
          : 'National equipment: only Logistics Fulfillment staff, Full Access or an Admin can edit or retire it.'} relationship="label">
          <span aria-label={i.canModify === false ? `${i.itemNumber} is in a warehouse` : `${i.itemNumber} is national equipment`} style={{ display: 'inline-flex', alignItems: 'center', padding: '0 8px' }}><LockClosedRegular /></span>
        </Tooltip>
      )}
      {canChange && (mayEdit || mayMove) && (
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Tooltip content={`More for ${i.itemNumber}`} relationship="label"><Button appearance="subtle" icon={<MoreHorizontalRegular />} /></Tooltip>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              {mayMove && <MenuItem icon={<ArrowRedoRegular />} onClick={onMove}>Move {i.itemNumber}</MenuItem>}
              {mayEdit && (
                <MenuItem icon={i.isActive ? <ArchiveRegular /> : <ArrowUndoRegular />} disabled={busy} onClick={() => onSetActive(!i.isActive)}>
                  {i.isActive ? 'Retire' : 'Bring back'} {i.itemNumber}
                </MenuItem>
              )}
            </MenuList>
          </MenuPopover>
        </Menu>
      )}
    </div>
  );
}
