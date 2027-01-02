import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { InventoryItem } from '../../api/types';
import { useCaseOptions, type CaseColor, type CaseOptions } from '../cases/caseOptions.api';
import { conditionOf, type Condition } from './conditionOf';

// Each name is a Fluent palette color, which has a light and a dark shade that text can be read on.
const useColors = makeStyles({
  None: {},
  Green: { backgroundColor: tokens.colorPaletteGreenBackground2, ':hover': { backgroundColor: tokens.colorPaletteGreenBackground2 } },
  Blue: { backgroundColor: tokens.colorPaletteBlueBackground2, ':hover': { backgroundColor: tokens.colorPaletteBlueBackground2 } },
  Yellow: { backgroundColor: tokens.colorPaletteYellowBackground2, ':hover': { backgroundColor: tokens.colorPaletteYellowBackground2 } },
  Orange: { backgroundColor: tokens.colorPalettePumpkinBackground2, ':hover': { backgroundColor: tokens.colorPalettePumpkinBackground2 } },
  Red: { backgroundColor: tokens.colorPaletteRedBackground2, ':hover': { backgroundColor: tokens.colorPaletteRedBackground2 } },
  Pink: { backgroundColor: tokens.colorPalettePinkBackground2, ':hover': { backgroundColor: tokens.colorPalettePinkBackground2 } },
  Purple: { backgroundColor: tokens.colorPalettePurpleBackground2, ':hover': { backgroundColor: tokens.colorPalettePurpleBackground2 } },
  Teal: { backgroundColor: tokens.colorPaletteTealBackground2, ':hover': { backgroundColor: tokens.colorPaletteTealBackground2 } },
  Brown: { backgroundColor: tokens.colorPaletteBrownBackground2, ':hover': { backgroundColor: tokens.colorPaletteBrownBackground2 } },
});

const useStyles = makeStyles({
  Regular: { fontWeight: tokens.fontWeightRegular },
  Semibold: { fontWeight: tokens.fontWeightSemibold },
  Bold: { fontWeight: tokens.fontWeightBold },
  italic: { fontStyle: 'italic' },
  // The list's own hover color would hide what the row says, so the row keeps its color and only darkens a little.
  colored: { color: tokens.colorNeutralForeground1, ':hover': { filter: 'brightness(0.96)' } },
  legend: { display: 'flex', flexWrap: 'wrap', gap: '4px 16px', marginBottom: '8px' },
  entry: { display: 'inline-flex', alignItems: 'center', gap: '6px' },
  swatch: { width: '16px', height: '16px', borderRadius: '3px', border: `1px solid ${tokens.colorNeutralStroke1}`, flexShrink: 0 },
});

const colorOf = (condition: Condition, options: CaseOptions): CaseColor =>
  ({ sealed: options.sealedColor, open: options.openColor, maintenance: options.maintenanceColor })[condition];

/** The row look of an item in the Inventory list: cases in their own type, and a background for its condition, as set under Settings. */
export function useConditionRow(chosen?: CaseOptions) {
  const saved = useCaseOptions();
  const options = chosen ?? saved;
  const styles = useStyles();
  const colors = useColors();
  return (i: Pick<InventoryItem, 'isCase' | 'isSealed' | 'maintenanceNote'>) => {
    const condition = conditionOf(i, options.useSeals);
    const color = condition ? colorOf(condition, options) : 'None';
    return mergeClasses(i.isCase && styles[options.caseWeight], i.isCase && options.caseItalic && styles.italic, color !== 'None' && colors[color], color !== 'None' && styles.colored) || undefined;
  };
}

export function Swatch({ color }: { color: CaseColor }) {
  const styles = useStyles();
  const colors = useColors();
  return <span aria-hidden className={mergeClasses(styles.swatch, colors[color])} />;
}

/** Says what the row colors mean. */
export function ConditionLegend() {
  const styles = useStyles();
  const options = useCaseOptions();
  const meanings: [Condition, string][] = options.useSeals
    ? [['sealed', 'Case, sealed'], ['open', 'Case, not sealed'], ['maintenance', 'Item or case that needs maintenance']]
    : [['open', 'Case'], ['maintenance', 'Item or case that needs maintenance']];
  const shown = meanings.filter(([condition]) => colorOf(condition, options) !== 'None');
  if (shown.length === 0) return null;
  return (
    <div role="group" aria-label="Row colors" className={styles.legend}>
      {shown.map(([condition, text]) => <span key={condition} className={styles.entry}><Swatch color={colorOf(condition, options)} />{text}</span>)}
    </div>
  );
}
