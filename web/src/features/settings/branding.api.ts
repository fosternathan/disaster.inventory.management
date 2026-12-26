import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { setCustomization, type Customization } from '../../app/brandingStore';

const KEY = 'branding';

/** Largest logo the API accepts (it checks too). */
export const MAX_LOGO_BYTES = 256 * 1024;
export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

interface Branding extends Partial<Customization> {
  logoDataUrl: string | null;
}

/** The header logo chosen in Settings, or null for the built-in one. Any signed-in user can read it. */
export function useBranding() {
  return useQuery({
    queryKey: [KEY],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data } = await apiClient.get<Branding>('/branding');
      setCustomization(data);
      return data;
    },
  });
}

/** Reads a chosen file as a data URL after checking its type and size, so the user gets a clear message before anything is sent. */
export function readLogoFile(file: File): Promise<string> {
  if (!LOGO_TYPES.includes(file.type)) return Promise.reject(new Error('Choose a PNG, JPEG or WebP image.'));
  if (file.size > MAX_LOGO_BYTES) return Promise.reject(new Error(`The image must be smaller than ${MAX_LOGO_BYTES / 1024} KB.`));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The image could not be read.'));
    reader.readAsDataURL(file);
  });
}

export function useSetLogo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dataUrl: string) => (await apiClient.put<Branding>('/branding/logo', { dataUrl })).data,
    onSuccess: (data) => {
      queryClient.setQueryData([KEY], data);
      queryClient.invalidateQueries({ queryKey: ['auditLogs'] });
    },
  });
}

export function useResetLogo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => (await apiClient.delete<Branding>('/branding/logo')).data,
    onSuccess: (data) => {
      queryClient.setQueryData([KEY], data);
      queryClient.invalidateQueries({ queryKey: ['auditLogs'] });
    },
  });
}

export function useSaveCustomization() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (own: Customization) => (await apiClient.put<Branding>('/branding/customization', own)).data,
    onSuccess: (data) => {
      setCustomization(data);
      queryClient.setQueryData([KEY], data);
      queryClient.invalidateQueries({ queryKey: ['auditLogs'] });
    },
  });
}
