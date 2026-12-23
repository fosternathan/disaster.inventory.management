import { useMemo, useState, type ReactNode } from 'react';
import { Button, MessageBar, MessageBarActions, MessageBarBody, MessageBarTitle } from '@fluentui/react-components';
import { ArrowSyncRegular } from '@fluentui/react-icons';

/** Banner shown inside an open detail dialog when someone else changed the record being viewed. */
export function RecordChangedNotice({ onRefresh }: { onRefresh: () => void }) {
  return (
    <MessageBar intent="warning" role="alert">
      <MessageBarBody>
        <MessageBarTitle>This record was changed</MessageBarTitle>
        Someone updated it while you have it open. Refresh to see the latest details; any unsaved edits here will be replaced.
      </MessageBarBody>
      <MessageBarActions>
        <Button size="small" icon={<ArrowSyncRegular />} onClick={onRefresh}>Refresh details</Button>
      </MessageBarActions>
    </MessageBar>
  );
}

interface Options<T> {
  /** The record as it is now in the auto-refreshing list; undefined when no detail is open. */
  live: T | undefined;
  /** Identifies the open record, so opening another one starts a fresh baseline. */
  id: number | undefined;
  /** Called with the latest record when the user chooses Refresh (point the dialog at it). */
  onRefresh: (latest: T) => void;
  /** Fields the user changes themself from inside the dialog (e.g. uploaded documents), which are not "someone else's change". */
  ignore?: readonly string[];
}

/**
 * Watches the record behind an open detail dialog. When the grid's background refresh brings in a different
 * version, `notice` is a banner with a Refresh action; `version` changes on refresh so the dialog (given
 * `key={version}`) reloads its form from the latest values.
 */
export function useRecordChange<T extends object>({ live, id, onRefresh, ignore = [] }: Options<T>): { notice: ReactNode; version: number } {
  const [baseline, setBaseline] = useState<{ id: number; value: string } | null>(null);
  const [version, setVersion] = useState(0);
  const ignoreKey = ignore.join(',');

  // react-query keeps a record's identity while it is unchanged, so this only re-serialises when the record changed.
  const current = useMemo(
    () => (live ? JSON.stringify(live, (key, value) => (ignoreKey && ignoreKey.split(',').includes(key) ? undefined : value)) : undefined),
    [live, ignoreKey],
  );

  if (id === undefined || current === undefined) {
    if (baseline) setBaseline(null);
    return { notice: null, version };
  }
  if (baseline?.id !== id) {
    // Opening a record (or switching to another) takes its current state as the baseline.
    setBaseline({ id, value: current });
    return { notice: null, version };
  }
  if (baseline.value === current) return { notice: null, version };

  const refresh = () => {
    setBaseline({ id, value: current });
    onRefresh(live!);
    setVersion((v) => v + 1);
  };
  return { notice: <RecordChangedNotice onRefresh={refresh} />, version };
}
