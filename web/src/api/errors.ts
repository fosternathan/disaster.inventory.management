import { AxiosError } from 'axios';

/** Extracts a human-readable message from a failed mutation's error (API BadRequest(string) responses). */
export function getErrorMessage(error: unknown, fallback = 'Something went wrong.'): string {
  if (error instanceof AxiosError) {
    const data = error.response?.data;
    if (typeof data === 'string' && data.trim()) return data;
    if (data && typeof data === 'object' && 'title' in data) return String((data as { title: unknown }).title);
  }
  return fallback;
}
