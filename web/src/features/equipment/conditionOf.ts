import type { InventoryItem } from '../../api/types';

export type Condition = 'maintenance' | 'sealed' | 'open';
type Conditioned = Pick<InventoryItem, 'isCase' | 'isSealed' | 'sealNumber' | 'maintenanceNote'>;

/** What a row's color says. Something to mend matters most, so it wins over the seal of a case. Without seals every case is alike. */
export const conditionOf = (i: Conditioned, useSeals = true): Condition | undefined =>
  i.maintenanceNote ? 'maintenance' : !i.isCase ? undefined : useSeals && i.isSealed ? 'sealed' : 'open';

/** The same in words, so nothing depends on seeing the color; a case that needs mending also says whether it is sealed. */
export const conditionText = (i: Conditioned, useSeals = true) =>
  [
    i.isCase && useSeals && (!i.isSealed ? 'Not sealed' : i.sealNumber ? `Sealed (${i.sealNumber})` : 'Sealed'),
    i.maintenanceNote && 'Needs maintenance',
  ].filter(Boolean).join(', ');
