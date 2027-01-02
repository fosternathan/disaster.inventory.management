import { useState } from 'react';
import { Button, Tooltip } from '@fluentui/react-components';
import { DeleteRegular, TextBulletListAddRegular } from '@fluentui/react-icons';
import type { ItemType } from '../../api/types';
import { CategoryItemsDialog, RemoveCategoryDialog } from '../stock-tiles/Categories';
import type { ItemGroupTile } from '../stock-tiles/stockTiles.api';

/** What can be done with an equipment category from its line in Lookups. `types` is undefined until loaded: until then it is not known what a category holds. */
export function CategoryActions({ category, categories, types }: { category: ItemGroupTile; categories: ItemGroupTile[]; types: ItemType[] | undefined }) {
  const [open, setOpen] = useState<'items' | 'remove' | null>(null);
  const close = () => setOpen(null);
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      <Tooltip content={`Items in ${category.name}`} relationship="label">
        <Button appearance="subtle" icon={<TextBulletListAddRegular />} disabled={!types} onClick={() => setOpen('items')} />
      </Tooltip>
      <Tooltip content={`Remove ${category.name}`} relationship="label">
        <Button appearance="subtle" icon={<DeleteRegular />} disabled={!types} onClick={() => setOpen('remove')} />
      </Tooltip>
      {open === 'items' && types && <CategoryItemsDialog category={category} types={types} onClose={close} />}
      {open === 'remove' && types && (
        <RemoveCategoryDialog category={category} count={types.filter((t) => t.itemGroupId === category.id).length} others={categories.filter((c) => c.id !== category.id)} onClose={close} />
      )}
    </div>
  );
}
