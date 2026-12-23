import { useEffect, useState } from 'react';
import { useIsFetching } from '@tanstack/react-query';
import { Spinner, makeStyles, tokens } from '@fluentui/react-components';

const SHOW_AT_LEAST_MS = 1500;

const useStyles = makeStyles({
  pill: {
    position: 'fixed',
    right: '16px',
    bottom: '16px',
    zIndex: 1000,
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '6px 12px',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow8,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    fontSize: tokens.fontSizeBase200,
  },
});

/** Tells the user when the grids' automatic background refresh is running (it is quick, so it stays up briefly). */
export function GridRefreshIndicator() {
  const styles = useStyles();
  const fetching = useIsFetching({
    predicate: (q) => {
      const interval = (q.options as { refetchInterval?: unknown }).refetchInterval;
      return interval !== undefined && interval !== false && q.state.data !== undefined;
    },
  }) > 0;
  const [visible, setVisible] = useState(false);

  // Show as soon as a poll starts; the effect below only schedules hiding it.
  if (fetching && !visible) setVisible(true);
  useEffect(() => {
    if (fetching) return;
    const timer = setTimeout(() => setVisible(false), SHOW_AT_LEAST_MS);
    return () => clearTimeout(timer);
  }, [fetching]);

  if (!visible) return null;
  return (
    <div className={styles.pill} role="status" aria-live="polite">
      <Spinner size="extra-tiny" />
      Refreshing data…
    </div>
  );
}
