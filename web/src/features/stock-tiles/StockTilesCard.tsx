import { useState } from 'react';
import { Body1Strong, Button, Caption1, Card, CardHeader, Checkbox, Input, MessageBar, MessageBarBody, Spinner, Text, makeStyles, tokens } from '@fluentui/react-components';
import { AddRegular, DeleteRegular } from '@fluentui/react-icons';
import { getErrorMessage } from '../../api/errors';
import { useItemGroupTiles, useSaveItemGroupTile, type ItemGroupTile } from './stockTiles.api';

/** With green, at most three colours. */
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

function GroupRow({ group }: { group: ItemGroupTile }) {
  const styles = useStyles();
  const save = useSaveItemGroupTile();
  const [form, setForm] = useState(() => formOf(group));
  const change = (next: Partial<typeof form>) => { save.reset(); setForm((f) => ({ ...f, ...next })); };
  const level = (at: number, next: Partial<LevelForm>) => change({ levels: form.levels.map((l, i) => (i === at ? { ...l, ...next } : l)) });
  const numbers = form.levels.map((l) => Number(l.below));
  const valid = numbers.every((n) => Number.isInteger(n) && n >= 1 && n <= 10000) && new Set(numbers).size === numbers.length;
  const changed = same(form) !== same(formOf(group));

  return (
    <div role="group" aria-label={group.name} className={styles.row}>
      <Text weight="semibold" className={styles.name}>{group.name}</Text>
      <Checkbox label="Dashboard" checked={form.dashboard} onChange={(_, d) => change({ dashboard: Boolean(d.checked) })} />
      <Checkbox label="SitRep" checked={form.sitrep} onChange={(_, d) => change({ sitrep: Boolean(d.checked) })} />
      <div className={styles.levels}>
        {form.levels.map((l, i) => (
          <span key={i} className={styles.level}>
            <span>Below</span>
            <Input className={styles.number} type="number" min={1} max={10000} aria-label={`Level ${i + 1}: fewer than`} value={l.below} onChange={(_, d) => level(i, { below: d.value })} />
            <input type="color" aria-label={`Level ${i + 1}: colour`} value={l.color} onChange={(e) => level(i, { color: e.target.value })} />
            <Button appearance="subtle" size="small" icon={<DeleteRegular />} aria-label={`Remove level ${i + 1}`} onClick={() => change({ levels: form.levels.filter((_, j) => j !== i) })} />
          </span>
        ))}
        <Button size="small" icon={<AddRegular />} disabled={form.levels.length >= MAX_LEVELS} onClick={() => change({ levels: [...form.levels, { below: '', color: form.levels.length ? '#d13438' : '#ffb900' }] })}>Add a level</Button>
      </div>
      <Button appearance="primary" size="small" disabled={!changed || !valid || save.isPending}
        onClick={() => save.mutate({ id: group.id, name: group.name, showOnDashboard: form.dashboard, showOnSitrep: form.sitrep, levels: form.levels.map((l) => ({ below: Number(l.below), color: l.color })) })}>Save</Button>
      {!valid && <Caption1>Each level needs its own whole number from 1 to 10000.</Caption1>}
      {save.isSuccess && <Caption1 role="status">Saved.</Caption1>}
      {save.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
    </div>
  );
}

/** Admin: which kinds of equipment have a tile on the dashboard and the SitReps screen, and the colours stock turns them. */
export function StockTilesCard() {
  const groups = useItemGroupTiles();
  return (
    <Card style={{ marginBottom: tokens.spacingVerticalL }}>
      <CardHeader header={<Body1Strong>Dashboard and SitRep tiles</Body1Strong>}
        description={<Caption1>The same for every Disaster Response. A tile is green while a Disaster Response has enough in stock, and takes a level's colour when it has fewer. Set up to two levels, such as yellow and red. Without levels a tile is red only when none are in stock.</Caption1>} />
      {groups.isLoading && <Spinner label="Loading the tiles..." />}
      {groups.isError && !groups.data && <MessageBar intent="error"><MessageBarBody>Couldn't load the tiles. Is the API running?</MessageBarBody></MessageBar>}
      <div>{groups.data?.map((g) => <GroupRow key={g.id} group={g} />)}</div>
    </Card>
  );
}
