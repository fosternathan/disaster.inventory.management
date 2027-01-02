import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import type { CaseContent, CaseDetail, CaseSize, SetCaseContents } from '../../api/types';

const base = (drId: number) => `/disaster-responses/${drId}/cases`;

export function useCases(drId: number | undefined) {
  return useQuery({ queryKey: ['cases', drId], enabled: drId !== undefined, queryFn: async () => (await apiClient.get<CaseDetail[]>(base(drId!))).data });
}

export function useCandidates(drId: number, caseId: number) {
  return useQuery({ queryKey: ['cases', drId, 'candidates', caseId], queryFn: async () => (await apiClient.get<CaseContent[]>(`${base(drId)}/${caseId}/candidates`)).data });
}

export async function fetchCase(drId: number, caseId: number) {
  return (await apiClient.get<CaseDetail>(`${base(drId)}/${caseId}`)).data;
}

/** The case a scanned number belongs to, or null when there is none. */
export async function lookupCase(drId: number, number: string): Promise<CaseDetail | null> {
  try {
    return (await apiClient.get<CaseDetail>(`${base(drId)}/lookup`, { params: { number } })).data;
  } catch (e) {
    if ((e as { response?: { status?: number } }).response?.status === 404) return null;
    throw e;
  }
}

/** Starts an empty cardboard box at a location, to send things that have no case. */
export async function newBox(drId: number, locationId: number) {
  return (await apiClient.post<CaseDetail>(base(drId), { locationId })).data;
}

export interface CaseSeal { number: string; sealedAtUtc: string | null; sealedBy: string; brokenAtUtc: string | null; brokenBy: string }

/** Every seal a case has had, the newest first. */
export function useCaseSeals(drId: number, caseId: number) {
  return useQuery({ queryKey: ['cases', drId, 'seals', caseId], queryFn: async () => (await apiClient.get<CaseSeal[]>(`${base(drId)}/${caseId}/seals`)).data });
}

/** Changes the dimensions of one case, not of its item type. */
export function useSetCaseSize(drId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ caseId, ...size }: CaseSize & { caseId: number }) => (await apiClient.put<CaseDetail>(`${base(drId)}/${caseId}/size`, size)).data,
    onSuccess: () => Promise.all([
      ...['cases', 'inventory'].map((key) => queryClient.invalidateQueries({ queryKey: [key, drId] })),
      queryClient.invalidateQueries({ queryKey: ['inventory', 'all'] }),
    ]),
  });
}

export function useSetContents(drId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ caseId, ...dto }: SetCaseContents & { caseId: number }) => (await apiClient.put<CaseDetail>(`${base(drId)}/${caseId}/contents`, dto)).data,
    onSuccess: () => Promise.all([
      ...['cases', 'inventory', 'shipments', 'locations', 'counts'].map((key) => queryClient.invalidateQueries({ queryKey: [key, drId] })),
      queryClient.invalidateQueries({ queryKey: ['inventory', 'all'] }),
    ]),
  });
}
