import { QueryClient } from '@tanstack/react-query';

/** Grid/list views poll on this interval per product requirement (auto-refresh). */
export const GRID_REFRESH_INTERVAL_MS = 30_000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 10_000,
    },
  },
});
