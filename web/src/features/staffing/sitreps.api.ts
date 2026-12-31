import { useMutation, useQuery } from '@tanstack/react-query';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';
import { apiClient } from '../../api/client';

/** One part of a report, in the words the PDF and the email use too. */
export interface SitRepSection { title: string; lines: string[] }

const base = (drId: number) => `/disaster-responses/${drId}/sitreps`;

/** A report as it was filed. */
export function useSitRep(drId: number, id: number | undefined) {
  return useQuery({
    queryKey: ['staffing', drId, 'sitreps', id], enabled: id !== undefined,
    queryFn: async () => (await apiClient.get<{ sections: SitRepSection[] }>(`${base(drId)}/${id}`)).data,
  });
}

/** The staff and equipment a report of this date would be filed with now. */
export function useSitRepFigures(drId: number, date: string, enabled: boolean) {
  return useQuery({
    queryKey: ['staffing', drId, 'sitreps/figures', date], enabled: enabled && date !== '', refetchInterval: GRID_REFRESH_INTERVAL_MS,
    queryFn: async () => (await apiClient.get<SitRepSection[]>(`${base(drId)}/figures?date=${date}`)).data,
  });
}

/** Emails the report to the DR's SitRep addresses and answers what to tell the user. */
export async function sendSitRep(drId: number, id: number, reportDate: string): Promise<string> {
  const { to } = (await apiClient.post<{ to: string[] }>(`${base(drId)}/${id}/email`)).data;
  return `Sent the ${reportDate} report to ${to.join(', ')}.`;
}

export const useSendSitRep = (drId: number) =>
  useMutation({ mutationFn: ({ id, reportDate }: { id: number; reportDate: string }) => sendSitRep(drId, id, reportDate) });

/** Downloads the report as a PDF, to print. */
export async function downloadSitRep(drId: number, id: number) {
  const response = await apiClient.get<Blob>(`${base(drId)}/${id}/pdf`, { responseType: 'blob' });
  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = /filename="?([^";]+)/.exec(String(response.headers['content-disposition'] ?? ''))?.[1] ?? 'sitrep.pdf';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
