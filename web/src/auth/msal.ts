import { PublicClientApplication, InteractionRequiredAuthError, type AccountInfo } from '@azure/msal-browser';

const clientId = import.meta.env.VITE_ENTRA_CLIENT_ID as string | undefined;
const tenantId = import.meta.env.VITE_ENTRA_TENANT_ID as string | undefined;
const apiScope = import.meta.env.VITE_ENTRA_API_SCOPE as string | undefined;

/**
 * Microsoft (Entra ID) sign-in is offered only when the build has the app registration details (client and tenant ID). Without
 * them the sign-in page shows the Microsoft option disabled and the emailed-code sign-in is the way in.
 */
export const entraEnabled = !!clientId && !!tenantId;

export const msalInstance = entraEnabled
  ? new PublicClientApplication({
      auth: {
        clientId: clientId!,
        authority: `https://login.microsoftonline.com/${tenantId}`,
        // The Entra app registration stores the redirect URI with a trailing slash (Terraform/azuread requires it) and Entra matches exactly.
        redirectUri: `${window.location.origin}/`,
        postLogoutRedirectUri: `${window.location.origin}/`,
      },
      cache: { cacheLocation: 'sessionStorage' },
    })
  : undefined;

const scopes = apiScope ? [apiScope] : [];

/** Completes a pending Entra redirect and returns the account already signed in in this tab, without starting a sign-in. */
export async function restoreEntraAccount(): Promise<AccountInfo | null> {
  if (!msalInstance) return null;
  await msalInstance.initialize();
  const result = await msalInstance.handleRedirectPromise();
  const account = result?.account ?? msalInstance.getActiveAccount() ?? msalInstance.getAllAccounts()[0] ?? null;
  if (account) msalInstance.setActiveAccount(account);
  return account;
}

/** Starts the Microsoft sign-in (leaves the page; the app comes back signed in). */
export async function startEntraSignIn(): Promise<void> {
  if (!msalInstance) return;
  await msalInstance.initialize();
  await msalInstance.loginRedirect({ scopes });
}

export async function getAccessToken(): Promise<string | null> {
  if (!msalInstance) return null;
  const account = msalInstance.getActiveAccount();
  if (!account) return null;
  try {
    return (await msalInstance.acquireTokenSilent({ scopes, account })).accessToken;
  } catch (e) {
    if (e instanceof InteractionRequiredAuthError) {
      await msalInstance.acquireTokenRedirect({ scopes, account });
    }
    throw e;
  }
}

/** Signs the Microsoft account out of this tab and returns to the app's sign-in page. */
export function signOutOfEntra() {
  return msalInstance?.logoutRedirect({ account: msalInstance.getActiveAccount() });
}

/** Testing aid: Admin acting as another role. Sent as X-Role-Override; the API ignores it in Production. */
export const roleOverride: { role: string | null } = { role: null };

/** The role an Admin is acting as (null for their own); sent with every API call as X-Role-Override. */
export function setRoleOverride(role: string | null) {
  roleOverride.role = role;
}

/**
 * The signed-in Microsoft account's profile photo as an object URL, or null when the account has none or Graph cannot give it
 * (the avatar then shows initials). Uses a silent Graph token with User.Read; nothing is shown to the user if it fails.
 */
export async function getProfilePhotoUrl(): Promise<string | null> {
  if (!msalInstance) return null;
  const account = msalInstance.getActiveAccount();
  if (!account) return null;
  try {
    const { accessToken } = await msalInstance.acquireTokenSilent({ scopes: ['User.Read'], account });
    const response = await fetch('https://graph.microsoft.com/v1.0/me/photo/$value', { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!response.ok) return null;
    return URL.createObjectURL(await response.blob());
  } catch {
    return null;
  }
}
