import type { ReactNode } from 'react';

/** A read-only value shown as data: a small label above the value, not an input control. Empty values show an em dash. */
export function DataField({ label, children, span }: { label: string; children: ReactNode; span?: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, gridColumn: span ? '1 / -1' : undefined }}>
      <span style={{ fontSize: 12, color: 'var(--colorNeutralForeground3)' }}>{label}</span>
      <span style={{ overflowWrap: 'anywhere', minHeight: 20 }}>{children || '—'}</span>
    </div>
  );
}
