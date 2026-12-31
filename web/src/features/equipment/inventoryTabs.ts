import type { InventoryItem } from '../../api/types';

export type InventoryTab = 'all' | 'items' | 'cases' | 'maintenance' | 'retired';

const TESTS: Record<InventoryTab, (i: InventoryItem) => boolean> = {
  all: (i) => i.isActive,
  items: (i) => i.isActive && !i.isCase,
  cases: (i) => i.isActive && i.isCase,
  maintenance: (i) => i.isActive && !!i.maintenanceNote,
  retired: (i) => !i.isActive,
};

export const INVENTORY_TABS: [InventoryTab, string][] = [['all', 'All'], ['items', 'Items'], ['cases', 'Cases'], ['maintenance', 'Needs maintenance'], ['retired', 'Retired']];

/** What a tab of the Inventory screen lists. Retired equipment is only ever on its own tab. */
export const onTab = (items: InventoryItem[], tab: InventoryTab) => items.filter(TESTS[tab]);
