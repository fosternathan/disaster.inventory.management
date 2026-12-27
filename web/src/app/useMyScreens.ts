import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../api/client';

/** Which screens the user's role has View on. Until it is known, or if it cannot be read, nothing is hidden: the API still decides. */
export function useCanSeeScreen(): (path: string) => boolean {
  const { data } = useQuery({
    queryKey: ['my-screens'],
    staleTime: 5 * 60_000,
    queryFn: async () => (await apiClient.get<{ hidden: string[] }>('/me/screens')).data,
  });
  const hidden = new Set(data?.hidden ?? []);
  return (path) => path === '/' || !hidden.has(path === '/dr-team' ? 'disaster-responses' : path.slice(1));
}
