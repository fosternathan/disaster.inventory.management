import { useState } from 'react';
import { Button, Checkbox, Divider, Field, Input, MessageBar, MessageBarBody, Text } from '@fluentui/react-components';
import { apiClient } from '../api/client';
import { getErrorMessage } from '../api/errors';
import { entraEnabled } from './msal';
import { getRememberedEmail, setRememberedEmail } from './rememberedEmail';
import { DEFAULT_NAME, useCustomization } from '../app/brandingStore';

interface LoginPageProps {
  /** Why the user is here (for example, their session ended). */
  message?: string;
  /** Called with the session token once the emailed code is accepted. */
  onSessionStarted: (token: string) => void | Promise<void>;
  onMicrosoftSignIn: () => void | Promise<void>;
}

const CODE_SENT = 'If that address can sign in to the Disaster Inventory Management System, a code has been emailed to it. The code expires in 10 minutes.';

/** Two ways in: Microsoft (Entra ID), and a six-digit code emailed to an address that has been given access. */
export function LoginPage({ message, onSessionStarted, onMicrosoftSignIn }: LoginPageProps) {
  const own = useCustomization();
  const [email, setEmail] = useState(getRememberedEmail);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rememberEmail, setRememberEmail] = useState(() => getRememberedEmail() !== '');

  const requestCode = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiClient.post('/auth/email/code', { email: email.trim() });
      setCodeSent(true);
    } catch (e) {
      setError(getErrorMessage(e, 'We could not send a code. Try again in a moment.'));
    } finally {
      setBusy(false);
    }
  };

  const signIn = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await apiClient.post<{ token: string }>('/auth/email/sign-in', { email: email.trim(), code: code.trim() });
      setRememberedEmail(rememberEmail ? email.trim() : '');
      await onSessionStarted(data.token);
    } catch (e) {
      setError(getErrorMessage(e, 'The code is incorrect or has expired. Request a new code and try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{ width: 'min(420px, 100%)', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <h1 style={{ margin: 0, fontSize: 24 }}>{own.appName || DEFAULT_NAME}</h1>
        <Text>Sign in to continue.</Text>
        {message && (
          <MessageBar intent="warning">
            <MessageBarBody>{message}</MessageBarBody>
          </MessageBar>
        )}

        <Button appearance="primary" disabled={!entraEnabled} onClick={() => void onMicrosoftSignIn()}>
          Sign in with Microsoft
        </Button>
        {!entraEnabled && <Text size={200}>Microsoft sign-in is not set up for this environment. Use email instead.</Text>}

        <Divider>or</Divider>

        <Text weight="semibold">Sign in with email</Text>
        {error && (
          <MessageBar intent="error">
            <MessageBarBody>{error}</MessageBarBody>
          </MessageBar>
        )}
        {codeSent && (
          <MessageBar intent="info">
            <MessageBarBody>{CODE_SENT}</MessageBarBody>
          </MessageBar>
        )}

        <Field label="Email address" required>
          <Input
            type="email"
            value={email}
            disabled={codeSent}
            onChange={(_, d) => setEmail(d.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !codeSent && email.trim()) void requestCode();
            }}
          />
        </Field>
        <Checkbox
          label="Remember my email address on this computer"
          checked={rememberEmail}
          onChange={(_, d) => {
            setRememberEmail(!!d.checked);
            if (!d.checked) setRememberedEmail('');
          }}
        />

        {!codeSent ? (
          <Button appearance="secondary" disabled={!email.trim() || busy} onClick={() => void requestCode()}>
            Email me a code
          </Button>
        ) : (
          <>
            <Field label="Six-digit code" required>
              <Input
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(_, d) => setCode(d.value.replace(/\D/g, ''))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && code.length === 6) void signIn();
                }}
              />
            </Field>
            <Button appearance="primary" disabled={code.length !== 6 || busy} onClick={() => void signIn()}>
              Sign in
            </Button>
            <Button
              appearance="subtle"
              onClick={() => {
                setCodeSent(false);
                setCode('');
                setError(null);
              }}
            >
              Use a different email address
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
