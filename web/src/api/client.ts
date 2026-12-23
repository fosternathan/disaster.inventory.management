import axios from 'axios';
import { entraEnabled, getAccessToken, roleOverride } from '../auth/msal';
import { getSessionToken, SESSION_EXPIRED_EVENT } from '../auth/session';

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? 'https://localhost:7233/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

// Entra ID mode sends the signed-in user's access token; otherwise the session token from the emailed-code sign-in.
apiClient.interceptors.request.use(async (config) => {
  if (entraEnabled) {
    const token = await getAccessToken();
    if (token) config.headers.Authorization = `Bearer ${token}`;
  } else {
    const session = getSessionToken();
    if (session) config.headers.Authorization = `Bearer ${session}`;
  }
  // Testing aid: an Admin acting as a lower role (the API only honors it outside Production).
  if (roleOverride.role) config.headers['X-Role-Override'] = roleOverride.role;
  return config;
});

// A rejected session (401) outside the sign-in endpoints sends the user back to the sign-in page.
apiClient.interceptors.response.use(undefined, (error) => {
  if (axios.isAxiosError(error) && error.response?.status === 401 && !String(error.config?.url ?? '').startsWith('/auth/')) {
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
  return Promise.reject(error);
});
