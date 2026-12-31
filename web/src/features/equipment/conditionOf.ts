import type { InventoryItem } from '../../api/types';

export type Condition = 'maintenance' | 'sealed' | 'open';
type Conditioned = Pick<InventoryItem, 'isCase' | 'isSealed' | 'maintenanceNote'>;

/** What a row's color says. Something to mend matters most, so it wins over the seal of a case. */
export const conditionOf = (i: Conditioned): Condition | undefined =>
  i.maintenanceNote ? 'maintenance' : !i.isCase ? undefined : i.isSealed ? 'sealed' : 'open';

/** The same in words, so nothing depends on seeing the color; a case that needs mending also says whether it is sealed. */
export const conditionText = (i: Conditioned) =>
  [i.isCase && (i.isSealed ? 'Sealed' : 'Not sealed'), i.maintenanceNote && 'Needs maintenance'].filter(Boolean).join(', ');
