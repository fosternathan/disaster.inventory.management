import { useRef, useState } from 'react';
import { Body1Strong, Button, Caption1, Card, CardHeader, MessageBar, MessageBarBody, tokens } from '@fluentui/react-components';
import { ArrowUploadRegular, DismissRegular } from '@fluentui/react-icons';
import { BrandMark } from '../../app/BrandMark';
import { AxiosError } from 'axios';
import { getErrorMessage } from '../../api/errors';
import { LOGO_TYPES, MAX_LOGO_BYTES, readLogoFile, useBranding, useResetLogo, useSetLogo } from './branding.api';

/** Admin: choose the logo shown at the left of the header, or go back to the built-in one. */
export function HeaderLogoCard() {
  const { data } = useBranding();
  const setLogo = useSetLogo();
  const resetLogo = useResetLogo();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const custom = Boolean(data?.logoDataUrl);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      await setLogo.mutateAsync(await readLogoFile(file));
    } catch (e) {
      // A file that fails the local checks throws a plain Error with a clear message; an API rejection is an AxiosError.
      setError(e instanceof Error && !(e instanceof AxiosError) ? e.message : getErrorMessage(e));
    } finally {
      if (input.current) input.current.value = '';
    }
  };

  return (
    <Card style={{ marginBottom: tokens.spacingVerticalL }}>
      <CardHeader
        header={<Body1Strong>Header logo</Body1Strong>}
        description={<Caption1>
          Shown at the left of the header for everyone. PNG, JPEG or WebP, under {MAX_LOGO_BYTES / 1024} KB; a square or wide image about 100 px tall looks best.
        </Caption1>}
      />
      {error && <MessageBar intent="error"><MessageBarBody>{error}</MessageBarBody></MessageBar>}
      <div style={{ display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalL, flexWrap: 'wrap' }}>
        <div aria-label="Current logo" style={{ minHeight: 44, display: 'flex', alignItems: 'center' }}><BrandMark size={40} /></div>
        <input
          ref={input}
          type="file"
          accept={LOGO_TYPES.join(',')}
          aria-label="Logo image file"
          hidden
          onChange={(e) => void choose(e.target.files?.[0])}
        />
        <Button icon={<ArrowUploadRegular />} appearance="primary" disabled={setLogo.isPending} onClick={() => input.current?.click()}>
          {custom ? 'Replace logo' : 'Upload logo'}
        </Button>
        {custom && (
          <Button icon={<DismissRegular />} disabled={resetLogo.isPending} onClick={() => resetLogo.mutate(undefined, { onError: (e) => setError(getErrorMessage(e)) })}>
            Use the default logo
          </Button>
        )}
      </div>
    </Card>
  );
}
