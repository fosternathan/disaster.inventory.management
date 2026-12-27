import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';
import type { CreateStaff, Gap, IssueItems, IssueRecord, ReturnItems, StaffPerson } from '../../api/types';

// Keyed by the Disaster Response, like the other equipment queries.
const base = (drId: number) => `/disaster-responses/${drId}`;

/** The DR's whole issue history, newest first; what is still out has no return date. */
export function useIssues(drId: number | undefined) {
  return useQuery({
    queryKey: ['issues', drId],
    enabled: drId !== undefined,
    queryFn: async () => (await apiClient.get<IssueRecord[]>(`${base(drId!)}/issues`)).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

export function useGap(drId: number | undefined) {
  return useQuery({
    queryKey: ['issue-gap', drId],
    enabled: drId !== undefined,
    queryFn: async () => (await apiClient.get<Gap>(`${base(drId!)}/issues/gap`)).data,
    staleTime: 10 * 60 * 1000,
  });
}

export function useStaff(drId: number | undefined) {
  return useQuery({
    queryKey: ['staff', drId],
    enabled: drId !== undefined,
    queryFn: async () => (await apiClient.get<StaffPerson[]>(`${base(drId!)}/staff`)).data,
  });
}

export function useAddStaff(drId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: CreateStaff) => (await apiClient.post<StaffPerson>(`${base(drId)}/staff`, dto)).data,
    onSuccess: (person) => {
      queryClient.setQueryData<StaffPerson[]>(['staff', drId], (people) => [...(people ?? []), person]);
      return queryClient.invalidateQueries({ queryKey: ['staff', drId] });
    },
  });
}

/** Issuing changes where items are, so inventory, locations and counts refresh with it. */
function useInvalidateIssues(drId: number) {
  const queryClient = useQueryClient();
  return () => Promise.all(['issues', 'inventory', 'locations', 'counts'].map((key) => queryClient.invalidateQueries({ queryKey: [key, drId] })));
}

export function useIssueItems(drId: number) {
  const invalidate = useInvalidateIssues(drId);
  return useMutation({
    // Fail at once with no signal (the screen then queues the request) instead of waiting for the network to return.
    networkMode: 'always',
    mutationFn: async (dto: IssueItems) => (await apiClient.post<IssueRecord[]>(`${base(drId)}/issues`, dto)).data,
    onSuccess: invalidate,
  });
}

export function useReturnItems(drId: number) {
  const invalidate = useInvalidateIssues(drId);
  return useMutation({
    networkMode: 'always',
    mutationFn: async (dto: ReturnItems) => (await apiClient.post<IssueRecord[]>(`${base(drId)}/issues/return`, dto)).data,
    onSuccess: invalidate,
  });
}

const documentUrl = (drId: number, recordId: number) => `${base(drId)}/issues/${recordId}/document`;
// The dates on the document are written in this device's time zone.
const zone = () => ({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });

/** Fetches the issue document (it needs the signed-in request, so it cannot be a plain link) and saves it. */
export async function downloadDocument(drId: number, recordId: number) {
  const response = await apiClient.get<Blob>(documentUrl(drId, recordId), { params: zone(), responseType: 'blob' });
  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = /filename="?([^";]+)/.exec(String(response.headers['content-disposition'] ?? ''))?.[1] ?? 'loan-record.pdf';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export const emailDocument = async (drId: number, recordId: number) =>
  (await apiClient.post<{ sentTo: string }>(`${documentUrl(drId, recordId)}/email`, null, { params: zone() })).data;

export function useEmailDocument(drId: number) {
  return useMutation({ mutationFn: (recordId: number) => emailDocument(drId, recordId) });
}

/** Hands issued equipment to national control; the person keeps it and returns it to the warehouse. */
export function useMoveToNational(drId: number) {
  const invalidate = useInvalidateIssues(drId);
  return useMutation({
    mutationFn: async (dto: { issueIds: number[]; locationId: number }) => (await apiClient.post<IssueRecord[]>(`${base(drId)}/issues/national`, dto)).data,
    onSuccess: invalidate,
  });
}
