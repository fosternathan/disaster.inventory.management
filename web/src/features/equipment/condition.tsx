import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { InventoryItem } from '../../api/types';
import { conditionOf, type Condition } from './conditionOf';

const useStyles = makeStyles({
  case: { fontWeight: tokens.fontWeightSemibold },
  maintenance: { backgroundColor: tokens.colorPaletteYellowBackground2, ':hover': { backgroundColor: tokens.colorPaletteYellowBackground2 } },
  sealed: { backgroundColor: tokens.colorPaletteGreenBackground2, ':hover': { backgroundColor: tokens.colorPaletteGreenBackground2 } },
  open: { backgroundColor: tokens.colorPaletteBlueBackground2, ':hover': { backgroundColor: tokens.colorPaletteBlueBackground2 } },
  // The list's own hover color would hide what the row says, so the row keeps its color and only darkens a little.
  colored: { color: tokens.colorNeutralForeground1, ':hover': { filter: 'brightness(0.96)' } },
  legend: { display: 'flex', flexWrap: 'wrap', gap: '4px 16px', marginBottom: '8px' },
  entry: { display: 'inline-flex', alignItems: 'center', gap: '6px' },
  swatch: { width: '16px', height: '16px', borderRadius: '3px', border: `1px solid ${tokens.colorNeutralStroke1}` },
});

/** The row look of an item in the Inventory list: cases in heavier type, and a background for its condition. */
export function useConditionRow() {
  const styles = useStyles();
  return (i: InventoryItem) => {
    const condition = conditionOf(i);
    return mergeClasses(i.isCase && styles.case, condition && styles[condition], condition && styles.colored) || undefined;
  };
}

const MEANINGS: [Condition, string][] = [['sealed', 'Case, sealed'], ['open', 'Case, not sealed'], ['maintenance', 'Item or case that needs maintenance']];

/** Says what the row colors mean. */
export function ConditionLegend() {
  const styles = useStyles();
  return (
    <div role="group" aria-label="Row colors" className={styles.legend}>
      {MEANINGS.map(([condition, text]) => (
        <span key={condition} className={styles.entry}><span aria-hidden className={mergeClasses(styles.swatch, styles[condition])} />{text}</span>
      ))}
    </div>
  );
}
