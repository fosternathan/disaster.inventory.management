import { useState } from 'react';
import { Body1Strong, Button, Caption1, Card, CardHeader, Field, Input, MessageBar, MessageBarBody, Switch, tokens } from '@fluentui/react-components';
import { getErrorMessage } from '../../api/errors';
import { useLodgingSettings, useSaveLodgingSettings, useTestLodging, type LodgingSettings } from './lodging.api';

function LodgingForm({ saved }: { saved: LodgingSettings }) {
  const [enabled, setEnabled] = useState(saved.enabled);
  const [apiUrl, setApiUrl] = useState(saved.apiUrl);
  const save = useSaveLodgingSettings();
  const test = useTestLodging();
  const changed = enabled !== saved.enabled || apiUrl !== saved.apiUrl;
  const edit = (change: () => void) => { save.reset(); test.reset(); change(); };
  return (
    <>
      <Switch label="Offer Lodging Management hotels in the Hotel list" checked={enabled} onChange={(_, d) => edit(() => setEnabled(d.checked))} />
      <Field label="API address" hint="The address of the Lodging Management API, such as https://lodging-api.example.org/api.">
        <Input type="url" value={apiUrl} maxLength={500} onChange={(_, d) => edit(() => setApiUrl(d.value))} />
      </Field>
      <MessageBar intent={saved.keySet ? 'info' : 'warning'} layout="multiline">
        <MessageBarBody>
          {saved.keySet
            ? 'This app has a key to call Lodging Management. Lodging Management must hold the same key.'
            : 'This app has no key yet, so Lodging Management will refuse it. Set the same LodgingApi--Key secret in both apps, then restart them.'}
        </MessageBarBody>
      </MessageBar>
      {save.isError && <MessageBar intent="error" layout="multiline"><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
      {save.isSuccess && <MessageBar intent="success"><MessageBarBody>Saved.</MessageBarBody></MessageBar>}
      {test.isError && <MessageBar intent="error" layout="multiline"><MessageBarBody>{getErrorMessage(test.error)}</MessageBarBody></MessageBar>}
      {test.data && <MessageBar intent={test.data.ok ? 'success' : 'error'} layout="multiline"><MessageBarBody>{test.data.message}</MessageBarBody></MessageBar>}
      <div style={{ display: 'flex', gap: tokens.spacingHorizontalS, flexWrap: 'wrap' }}>
        <Button appearance="primary" disabled={!changed || save.isPending}
          onClick={() => save.mutate({ enabled, apiUrl }, { onSuccess: (now) => { setEnabled(now.enabled); setApiUrl(now.apiUrl); } })}>Save hotel source</Button>
        {/* The test uses the saved address, so it waits until there is nothing unsaved. */}
        <Button disabled={changed || !saved.apiUrl || test.isPending} onClick={() => { save.reset(); test.mutate(); }}>{test.isPending ? 'Testing...' : 'Test connection'}</Button>
      </div>
    </>
  );
}

/** Admin: whether hotels are also read from the Disaster Lodging Management System, from where, and whether it lets this app in. */
export function LodgingCard() {
  const { data, isError } = useLodgingSettings();
  return (
    <Card style={{ marginBottom: tokens.spacingVerticalL }}>
      <CardHeader header={<Body1Strong>Hotels from Disaster Lodging Management</Body1Strong>}
        description={<Caption1>Adds each Disaster Response's hotels there, matched by DR number, to the Hotel list on the staff form. While it is on, only an Admin can add or change a hotel here.</Caption1>} />
      {isError && <MessageBar intent="error"><MessageBarBody>Couldn't load these settings. Is the API running?</MessageBarBody></MessageBar>}
      {data && <LodgingForm saved={data} />}
    </Card>
  );
}
