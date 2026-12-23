import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FluentProvider, webLightTheme } from '@fluentui/react-components';
import { useRecordChange } from './useRecordChange';
import { formatRefreshedAgo } from './LastRefreshed';

interface Rec { id: number; name: string; documents: string[] }

function Harness({ live, onRefresh }: { live: Rec; onRefresh: (r: Rec) => void }) {
  const { notice, version } = useRecordChange<Rec>({ live, id: live.id, onRefresh, ignore: ['documents'] });
  return <FluentProvider theme={webLightTheme}><span>v{version}</span>{notice}</FluentProvider>;
}

describe('useRecordChange', () => {
  it('shows a banner with Refresh when the live record changes, and clears it after refreshing', async () => {
    const onRefresh = vi.fn();
    const { rerender } = render(<Harness live={{ id: 1, name: 'A', documents: [] }} onRefresh={onRefresh} />);
    expect(screen.queryByText('This record was changed')).toBeNull();
    rerender(<Harness live={{ id: 1, name: 'B', documents: [] }} onRefresh={onRefresh} />);
    await userEvent.click(screen.getByRole('button', { name: /refresh details/i }));
    expect(onRefresh).toHaveBeenCalledWith({ id: 1, name: 'B', documents: [] });
    expect(screen.queryByText('This record was changed')).toBeNull();
    expect(screen.getByText('v1')).toBeTruthy();
  });

  it('ignores changes to ignored fields', () => {
    const { rerender } = render(<Harness live={{ id: 1, name: 'A', documents: [] }} onRefresh={vi.fn()} />);
    rerender(<Harness live={{ id: 1, name: 'A', documents: ['x.pdf'] }} onRefresh={vi.fn()} />);
    expect(screen.queryByText('This record was changed')).toBeNull();
  });
});

describe('formatRefreshedAgo', () => {
  it('words the age', () => {
    expect(formatRefreshedAgo(0, 30_000)).toBe('just now');
    expect(formatRefreshedAgo(0, 60_000)).toBe('1 minute ago');
    expect(formatRefreshedAgo(0, 5 * 60_000)).toBe('5 minutes ago');
    expect(formatRefreshedAgo(0, 2 * 3_600_000)).toBe('2 hours ago');
  });
});
