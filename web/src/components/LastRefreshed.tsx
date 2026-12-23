import { useEffect, useState } from 'react';
import { Caption1, tokens } from '@fluentui/react-components';

/** "Just now", "1 minute ago", "5 minutes ago", "2 hours ago". */
export function formatRefreshedAgo(updatedAt: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - updatedAt) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} hour${hours === 1 ? '' : 's'} ago`;
}

/** Grid caption showing when the data last refreshed; re-evaluates every 15s so the wording stays current. */
export function LastRefreshed({ updatedAt, isRefreshing }: { updatedAt: number; isRefreshing?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  // Fresh data can arrive between ticks, so never show a clock older than the data itself.
  const shownNow = Math.max(now, updatedAt);
  return (
    <Caption1 style={{ color: tokens.colorNeutralForeground3 }} aria-live="off">
      {isRefreshing ? 'Refreshing…' : `Last refreshed ${formatRefreshedAgo(updatedAt, shownNow)}`}
    </Caption1>
  );
}
