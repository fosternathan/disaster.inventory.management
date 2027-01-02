import { useState } from 'react';
import {
  Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Option,
} from '@fluentui/react-components';
import { AddRegular } from '@fluentui/react-icons';
import { Dropdown } from '../../components/Dropdown';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { getErrorMessage } from '../../api/errors';
import type { ItemType } from '../../api/types';
import { useAddCategory, useAddItemTypes, useRemoveCategory, type ItemGroupTile } from './stockTiles.api';

const itemTypes = (count: number) => `${count} item type${count === 1 ? '' : 's'}`;
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
const label = (t: ItemType) => `${t.name} – ${t.description}`;

/** Adds an equipment category; its item types and tile are set on its own line afterwards. */
export function AddCategory() {
  const add = useAddCategory();
  const [name, setName] = useState('');
  return (
    <form onSubmit={(e) => { e.preventDefault(); add.mutate(name.trim(), { onSuccess: () => setName('') }); }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 8 }}>
        <Field label="New category"><Input maxLength={100} value={name} onChange={(_, d) => { add.reset(); setName(d.value); }} /></Field>
        <Button type="submit" icon={<AddRegular />} disabled={!name.trim() || add.isPending}>Add category</Button>
      </div>
      {add.isSuccess && <span role="status">{`Added ${add.data.name}. Use Items on its line to put item types in it.`}</span>}
      {add.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(add.error)}</MessageBarBody></MessageBar>}
    </form>
  );
}

/** What is in a category, and every other item type to add to it. */
export function CategoryItemsDialog({ category, types, onClose }: { category: ItemGroupTile; types: ItemType[]; onClose: () => void }) {
  const add = useAddItemTypes();
  const [chosen, setChosen] = useState<number[]>([]);
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const inside = types.filter((t) => t.itemGroupId === category.id).sort(byName);
  const others = types.filter((t) => t.itemGroupId !== category.id && (chosen.includes(t.id) || `${label(t)} ${t.itemGroupName}`.toLowerCase().includes(term))).sort(byName);
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ width: 'min(720px, 95vw)', maxWidth: 'min(720px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>{`Items in ${category.name}`}</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {add.isError && <MessageBar intent="error" style={{ flexShrink: 0 }}><MessageBarBody>{getErrorMessage(add.error)}</MessageBarBody></MessageBar>}
            {inside.length === 0 ? <span>Nothing is in this category yet.</span> : (
              <ul aria-label={`In ${category.name}`} style={{ margin: 0 }}>{inside.map((t) => <li key={t.id}>{label(t)}</li>)}</ul>
            )}
            <span>An item type is in one category, so adding it here takes it out of the one it is in now. Every item of that type follows it, on every Disaster Response.</span>
            <Field label="Find an item type to add"><Input value={search} onChange={(_, d) => setSearch(d.value)} /></Field>
            <div role="group" aria-label="Item types to add" style={{ display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
              {others.map((t) => (
                <Checkbox key={t.id} label={`${label(t)} (now in ${t.itemGroupName})`} checked={chosen.includes(t.id)}
                  onChange={(_, d) => setChosen((list) => (d.checked ? [...list, t.id] : list.filter((x) => x !== t.id)))} />
              ))}
              {others.length === 0 && <span>No other item type matches.</span>}
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Close</Button>
            <Button appearance="primary" disabled={chosen.length === 0 || add.isPending} onClick={() => add.mutate({ id: category.id, itemTypeIds: chosen }, { onSuccess: onClose })}>
              {chosen.length ? `Add ${itemTypes(chosen.length)}` : 'Add'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

/** Removes a category, first asking where its item types go. */
export function RemoveCategoryDialog({ category, count, others, onClose }: { category: ItemGroupTile; count: number; others: ItemGroupTile[]; onClose: () => void }) {
  const remove = useRemoveCategory();
  const [moveTo, setMoveTo] = useState<number | null>(null);
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ width: 'min(520px, 95vw)', maxWidth: 'min(520px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>{`Remove ${category.name}?`}</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {remove.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(remove.error)}</MessageBarBody></MessageBar>}
            <span>{`${count ? `${itemTypes(count)} will move to the category you choose. ` : 'Nothing is in it. '}No equipment is deleted. Its tile and stock levels go, on every Disaster Response.`}</span>
            {count > 0 && (
              <Field label="Move its item types to" required>
                <Dropdown value={others.find((g) => g.id === moveTo)?.name ?? ''} selectedOptions={moveTo ? [String(moveTo)] : []} onOptionSelect={(_, d) => setMoveTo(d.optionValue ? Number(d.optionValue) : null)}>
                  {others.map((g) => <Option key={g.id} value={String(g.id)} text={g.name}>{g.name}</Option>)}
                </Dropdown>
              </Field>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={(count > 0 && !moveTo) || remove.isPending} onClick={() => remove.mutate({ id: category.id, moveTo }, { onSuccess: onClose })}>Remove</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
