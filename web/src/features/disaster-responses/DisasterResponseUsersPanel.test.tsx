import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DisasterResponseUsersPanel } from './DisasterResponseUsersPanel';

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock('../../api/client', () => ({ apiClient: api }));

const member = (email: string, extra = {}) => ({ email, isLead: false, canInventory: true, canShip: true, canReceive: true, canIssue: true, ...extra });
const wrap = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><DisasterResponseUsersPanel disasterResponseId={7} /></QueryClientProvider>);

describe('DR users panel', () => {
  beforeEach(() => { api.get.mockReset().mockResolvedValue({ data: { members: [member('lead@example.org', { isLead: true }), member('dana@example.org')] } }); api.put.mockReset(); });
  afterEach(cleanup);

  it('shows each person with their permissions, and a lead has them all', async () => {
    wrap();
    expect(await screen.findByText('dana@example.org')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'lead@example.org Shipping' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'dana@example.org Shipping' })).toBeChecked();
  });

  it('saves a changed permission and a newly added person', async () => {
    api.put.mockResolvedValue({ data: { members: [] } });
    wrap();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'dana@example.org Receiving' }));
    fireEvent.change(screen.getByPlaceholderText('name@example.org'), { target: { value: 'New@Example.org' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save users' }));
    await waitFor(() => expect(api.put).toHaveBeenCalled());
    const members = api.put.mock.calls[0][1].members;
    expect(members.find((m: { email: string }) => m.email === 'dana@example.org').canReceive).toBe(false);
    expect(members.find((m: { email: string }) => m.email === 'new@example.org')).toMatchObject({ isLead: false, canInventory: true });
  });
});
