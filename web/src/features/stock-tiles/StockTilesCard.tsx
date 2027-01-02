import { useState } from 'react';
import { Body1Strong, Button, Caption1, Card, CardHeader, Checkbox, Input, MessageBar, MessageBarBody, Spinner, Text, makeStyles, tokens } from '@fluentui/react-components';
import { AddRegular, DeleteRegular } from '@fluentui/react-icons';
import { getErrorMessage } from '../../api/errors';
import type { ItemType } from '../../api/types';
import { useItemTypes } from '../equipment/equipment.api';
import { AddCategory, CategoryItemsDialog, RemoveCategoryDialog } from './Categories';
import { useItemGroupTiles, useSaveItemGroupTile, type ItemGroupTile } from './stockTiles.api';

/** With green, at most three colors. */
const MAX_LEVELS = 2;

const useStyles = makeStyles({
  row: {
    display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalM,
    paddingTop: tokens.spacingVerticalS, paddingBottom: tokens.spacingVerticalS, borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  name: { width: '120px' },
  levels: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalS, flexGrow: 1 },
  level: { display: 'inline-flex', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  number: { width: '90px' },
});

interface LevelForm { below: string; color: string }
const formOf = (g: ItemGroupTile) => ({ dashboard: g.showOnDashboard, sitrep: g.showOnSitrep, levels: g.levels.map((l): LevelForm => ({ below: String(l.below), color: l.color })) });

/** Compared without regard to order: the API answers highest level first. */
const same = (f: ReturnType<typeof formOf>) => JSON.stringify({ ...f, levels: [...f.levels].sort((a, b) => Number(b.below) - Number(a.below)) });

/** `types` is undefined until the item types have loaded: until then it is not known what a category holds, so it cannot be changed. */
function GroupRow({ group, groups, types }: { group: ItemGroupTile; groups: ItemGroupTile[]; types: ItemType[] | undefined }) {
  const styles = useStyles();
  const save = useSaveItemGroupTile();
  const [form, setForm] = useState(() => formOf(group));
  const [open, setOpen] = useState<'items' | 'remove' | null>(null);
  const count = types?.filter((t) => t.itemGroupId === group.id).length;
  const change = (next: Partial<typeof form>) => { save.reset(); setForm((f) => ({ ...f, ...next })); };
  const level = (at: number, next: Partial<LevelForm>) => change({ levels: form.levels.map((l, i) => (i === at ? { ...l, ...next } : l)) });
  const numbers = form.levels.map((l) => Number(l.below));
  const valid = numbers.every((n) => Number.isInteger(n) && n >= 1 && n <= 10000) && new Set(numbers).size === numbers.length;
  const changed = same(form) !== same(formOf(group));

  return (
    <div role="group" aria-label={group.name} className={styles.row}>
      <Text weight="semibold" className={styles.name}>{group.name}</Text>
      <Button size="small" disabled={!types} onClick={() => setOpen('items')}>{count === undefined ? 'Items' : `Items (${count})`}</Button>
      <Checkbox label="Dashboard" checked={form.dashboard} onChange={(_, d) => change({ dashboard: Boolean(d.checked) })} />
      <Checkbox label="SitRep" checked={form.sitrep} onChange={(_, d) => change({ sitrep: Boolean(d.checked) })} />
      <div className={styles.levels}>
        {form.levels.map((l, i) => (
          <span key={i} className={styles.level}>
            <span>Below</span>
            <Input className={styles.number} type="number" min={1} max={10000} aria-label={`Level ${i + 1}: fewer than`} value={l.below} onChange={(_, d) => level(i, { below: d.value })} />
            <input type="color" aria-label={`Level ${i + 1}: color`} value={l.color} onChange={(e) => level(i, { color: e.target.value })} />
            <Button appearance="subtle" size="small" icon={<DeleteRegular />} aria-label={`Remove level ${i + 1}`} onClick={() => change({ levels: form.levels.filter((_, j) => j !== i) })} />
          </span>
        ))}
        <Button size="small" icon={<AddRegular />} disabled={form.levels.length >= MAX_LEVELS} onClick={() => change({ levels: [...form.levels, { below: '', color: form.levels.length ? '#d13438' : '#ffb900' }] })}>Add a level</Button>
      </div>
      <Button appearance="primary" size="small" disabled={!changed || !valid || save.isPending}
        onClick={() => save.mutate({ id: group.id, name: group.name, showOnDashboard: form.dashboard, showOnSitrep: form.sitrep, levels: form.levels.map((l) => ({ below: Number(l.below), color: l.color })) })}>Save</Button>
      <Button appearance="subtle" size="small" icon={<DeleteRegular />} aria-label={`Remove ${group.name}`} disabled={!types} onClick={() => setOpen('remove')} />
      {!valid && <Caption1>Each level needs its own whole number from 1 to 10000.</Caption1>}
      {save.isSuccess && <Caption1 role="status">Saved.</Caption1>}
      {save.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
      {open === 'items' && types && <CategoryItemsDialog category={group} types={types} onClose={() => setOpen(null)} />}
      {open === 'remove' && <RemoveCategoryDialog category={group} count={count ?? 0} others={groups.filter((g) => g.id !== group.id)} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Admin: the equipment categories, what is in each, which have a tile on the dashboard and the SitReps screen, and the colors stock turns them. */
export function StockTilesCard() {
  const groups = useItemGroupTiles();
  const types = useItemTypes();
  return (
    <Card style={{ marginBottom: tokens.spacingVerticalL }}>
      <CardHeader header={<Body1Strong>Equipment categories and tiles</Body1Strong>}
        description={<Caption1>Every item type is in one category. Items shows what is in a category and adds more. The categories and their tiles are the same for every Disaster Response. A tile is green while a Disaster Response has enough in stock, and takes a level's color when it has fewer. Set up to two levels, such as yellow and red. Without levels a tile is red only when none are in stock.</Caption1>} />
      <AddCategory />
      {groups.isLoading && <Spinner label="Loading the tiles..." />}
      {groups.isError && !groups.data && <MessageBar intent="error"><MessageBarBody>Couldn't load the tiles. Is the API running?</MessageBarBody></MessageBar>}
      {types.isError && !types.data && <MessageBar intent="error"><MessageBarBody>Couldn't load the item types, so what is in a category cannot be changed.</MessageBarBody></MessageBar>}
      <div>{groups.data?.map((g) => <GroupRow key={g.id} group={g} groups={groups.data} types={types.data} />)}</div>
    </Card>
  );
}
