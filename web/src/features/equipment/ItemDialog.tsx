import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { EditRegular } from '@fluentui/react-icons';
import { ItemStatusPill } from '../../components/Pills';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import type { InventoryItem } from '../../api/types';
import { sizeText } from './caseSize';
import { conditionText } from './conditionOf';
import { ItemHistory } from './ItemHistory';

const useStyles = makeStyles({
  content: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '24px', alignItems: 'start', alignContent: 'start' },
  // Details beside the history when there is room, above it on a phone.
  both: { minHeight: '420px', '@media (min-width: 800px)': { gridTemplateColumns: 'minmax(260px, 1fr) minmax(0, 2fr)' } },
  heading: { margin: '0 0 8px', fontSize: tokens.fontSizeBase400 },
  list: { display: 'grid', gridTemplateColumns: 'max-content minmax(0, 1fr)', gap: '6px 16px', margin: 0 },
  term: { color: tokens.colorNeutralForeground3 },
  value: { margin: 0, overflowWrap: 'anywhere' },
});

interface Props {
  item: InventoryItem;
  /** The number of the Disaster Response it is on. */
  drNumber: string;
  canSeeHistory: boolean;
  canSeePrice: boolean;
  /** Absent when the signed-in user may not edit this item. */
  onEdit?: () => void;
  onClose: () => void;
}

/** One item: what it is and where it is now, with everything recorded about it alongside. */
export function ItemDialog({ item, drNumber, canSeeHistory, canSeePrice, onEdit, onClose }: Props) {
  const styles = useStyles();
  // What is blank is left out, so the list is only as long as what is known.
  const details: [string, React.ReactNode][] = [
    ['Description', item.description],
    ['Type', item.itemTypeName],
    ['Status', <span key="status"><ItemStatusPill status={item.status} />{!item.isActive && ' (retired)'}</span>],
    ['Condition', conditionText(item)],
    ['Disaster Response', item.inWarehouse ? '' : drNumber],
    ['Location', item.locationName],
    ['In case', item.parentCaseNumber],
    ['Holds', item.isCase ? `${item.childCount} item${item.childCount === 1 ? '' : 's'}` : ''],
    ['Dimensions', sizeText(item)],
    ['Serial', item.serialNumber],
    ['Asset', item.assetNumber],
    ['Manufacturer', item.manufacturer],
    ['Model', item.modelNumber],
    ['Accessories', item.accessories],
    ['Vendor', item.vendorName],
    ['Purchase price', canSeePrice && item.purchasePrice !== null ? item.purchasePrice.toLocaleString('en-US', { style: 'currency', currency: 'USD' }) : ''],
    ['Received via', item.receivedVia],
  ];
  const width = canSeeHistory ? 'min(1100px, 95vw)' : 'min(560px, 95vw)';
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ width, maxWidth: width }}>
        <DialogBody>
          <ThemedDialogTitle>{item.itemNumber}</ThemedDialogTitle>
          <DialogContent className={mergeClasses(styles.content, canSeeHistory && styles.both)}>
            <section aria-label="Details">
              <h3 className={styles.heading}>Details</h3>
              <dl className={styles.list}>
                {details.filter(([, value]) => value).map(([name, value]) => (
                  <div key={name} style={{ display: 'contents' }}><dt className={styles.term}>{name}</dt><dd className={styles.value}>{value}</dd></div>
                ))}
              </dl>
            </section>
            {canSeeHistory && (
              <section aria-label="History">
                <h3 className={styles.heading}>History</h3>
                <ItemHistory item={item} />
              </section>
            )}
          </DialogContent>
          <DialogActions>
            {onEdit && <Button icon={<EditRegular />} onClick={onEdit}>Edit</Button>}
            <Button appearance="primary" onClick={onClose}>Done</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
