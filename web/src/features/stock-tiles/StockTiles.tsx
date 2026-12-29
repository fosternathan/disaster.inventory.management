import { makeStyles, tokens } from '@fluentui/react-components';
import type { StockTile } from './stockTiles.api';

const useStyles = makeStyles({
  list: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))',
    gap: tokens.spacingHorizontalS,
    listStyleType: 'none',
    margin: 0,
    padding: 0,
  },
  tile: { backgroundColor: tokens.colorNeutralBackground1, borderRadius: tokens.borderRadiusMedium, border: `1px solid ${tokens.colorNeutralStroke2}`, overflow: 'hidden' },
  upper: { padding: tokens.spacingHorizontalS, borderTop: `4px solid ${tokens.colorNeutralStroke1}`, backgroundColor: tokens.colorNeutralBackground4, color: tokens.colorNeutralForeground1 },
  count: { fontSize: tokens.fontSizeHero700, lineHeight: tokens.lineHeightHero700, fontWeight: tokens.fontWeightSemibold },
  lower: { padding: tokens.spacingHorizontalS },
  name: { fontWeight: tokens.fontWeightSemibold, overflowWrap: 'anywhere' },
  small: { fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200 },
});

/** A light tint of the level's colour under a strip of the colour itself. Mixed with the theme's background, so the text reads in light and dark mode. */
const header = (color: string) => ({ backgroundColor: `color-mix(in srgb, ${color} 25%, ${tokens.colorNeutralBackground1})`, borderTop: `4px solid ${color}` });

/** The colour is never the only sign: the tile says in words how its stock stands. */
const standing = (t: StockTile) => (t.below !== null ? `Below ${t.below}` : t.color ? 'Ample' : '');

/** One tile for each kind of equipment, coloured by how much is in stock. */
export function StockTiles({ tiles, label }: { tiles: StockTile[]; label: string }) {
  const styles = useStyles();
  if (tiles.length === 0) return null;
  return (
    <ul className={styles.list} aria-label={label}>
      {tiles.map((t) => (
        <li key={t.itemGroupId} className={styles.tile}>
          <div className={styles.upper} style={t.color ? header(t.color) : undefined}>
            <div className={styles.count}>{t.inStock}</div>
            <div className={styles.small}>in stock</div>
          </div>
          <div className={styles.lower}>
            <div className={styles.name}>{t.name}</div>
            <div className={styles.small}>{`${t.issued} issued`}</div>
            {standing(t) && <div className={styles.small}>{standing(t)}</div>}
          </div>
        </li>
      ))}
    </ul>
  );
}
