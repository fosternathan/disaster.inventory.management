import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';

export const CASE_COLORS = ['None', 'Green', 'Blue', 'Yellow', 'Orange', 'Red', 'Pink', 'Purple', 'Teal', 'Brown'] as const;
export type CaseColor = (typeof CASE_COLORS)[number];
export const CASE_WEIGHTS = ['Regular', 'Semibold', 'Bold'] as const;
export type CaseWeight = (typeof CASE_WEIGHTS)[number];

/** Whether this installation seals its cases, and how cases look on the Inventory list. */
export interface CaseOptions {
  useSeals: boolean;
  sealedColor: CaseColor;
  openColor: CaseColor;
  maintenanceColor: CaseColor;
  caseWeight: CaseWeight;
  caseItalic: boolean;
}

export const DEFAULT_CASE_OPTIONS: CaseOptions = {
  useSeals: true, sealedColor: 'Green', openColor: 'Blue', maintenanceColor: 'Yellow', caseWeight: 'Semibold', caseItalic: false,
};

const KEY = ['caseOptions'];

const useCaseOptionsQuery = () => useQuery({
  queryKey: KEY,
  staleTime: 5 * 60 * 1000,
  queryFn: async () => (await apiClient.get<CaseOptions>('/case-options')).data,
});

/** The saved options, or the built-in ones until they have loaded (and offline). */
export const useCaseOptions = (): CaseOptions => useCaseOptionsQuery().data ?? DEFAULT_CASE_OPTIONS;

/** The same for the settings page, which must not start from the built-in ones when others are saved. */
export const useSavedCaseOptions = useCaseOptionsQuery;

export function useSaveCaseOptions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (options: CaseOptions) => (await apiClient.put<CaseOptions>('/case-options', options)).data,
    onSuccess: (saved) => {
      queryClient.setQueryData(KEY, saved);
      void queryClient.invalidateQueries({ queryKey: ['auditLogs'] });
    },
  });
}
