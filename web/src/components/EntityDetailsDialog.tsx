import type { ReactNode } from 'react';
import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Text, makeStyles, tokens } from '@fluentui/react-components';
import { ThemedDialogTitle } from './ThemedDialogTitle';

interface Detail {
  label: string;
  value: ReactNode;
}

interface EntityDetailsDialogProps {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  details: Detail[];
}

const useStyles = makeStyles({
  content: {
    display: 'grid',
    gap: '12px 20px',
    // minmax(0, …) on both columns lets long values shrink and wrap instead of widening the dialog.
    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 2fr)',
    overflowX: 'hidden',
  },
  label: {
    color: tokens.colorNeutralForeground3,
    fontWeight: tokens.fontWeightSemibold,
    overflowWrap: 'anywhere',
  },
  value: {
    minWidth: 0,
    overflowWrap: 'anywhere',
    '& img, & table': { maxWidth: '100%' },
  },
});

export function EntityDetailsDialog({ title, open, onOpenChange, details }: EntityDetailsDialogProps) {
  const styles = useStyles();
  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface style={{ maxWidth: 'min(720px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>{title}</ThemedDialogTitle>
          <DialogContent className={styles.content}>
            {details.map((detail) => (
              <div key={detail.label} style={{ display: 'contents' }}>
                <Text className={styles.label}>{detail.label}</Text>
                <div className={styles.value}>{detail.value || '—'}</div>
              </div>
            ))}
          </DialogContent>
          <DialogActions>
            <Button appearance="primary" onClick={() => onOpenChange(false)}>Close</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
