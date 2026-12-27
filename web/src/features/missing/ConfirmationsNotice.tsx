import { Button, MessageBar, MessageBarBody, MessageBarTitle } from '@fluentui/react-components';
import { getErrorMessage } from '../../api/errors';
import { useCurrentDr } from '../disaster-responses/CurrentDrContext';
import { useConfirmItem, useConfirmations } from './missing.api';

/** Items added to the current DR that someone on site still has to confirm are really there. Shows nothing when there are none. */
export function ConfirmationsNotice() {
  const drId = useCurrentDr()?.current?.id;
  const { data } = useConfirmations(drId);
  const confirm = useConfirmItem(drId ?? 0);
  if (!data?.length) return null;
  return (
    <MessageBar intent="warning" layout="multiline" style={{ flexShrink: 0, marginBottom: 12 }}>
      <MessageBarBody>
        <MessageBarTitle>{data.length === 1 ? '1 item was added' : `${data.length} items were added`}</MessageBarTitle>
        Confirm that each one is actually at the site.
        {confirm.isError && <div role="alert">{getErrorMessage(confirm.error)}</div>}
        <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0' }}>
          {data.map((c) => (
            <li key={c.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: '4px 0' }}>
              <span style={{ flex: 1, minWidth: 200 }}>{c.itemNumber} – {c.description || c.itemTypeName} at {c.locationName}</span>
              <Button size="small" appearance="primary" disabled={confirm.isPending} aria-label={`${c.itemNumber} is here`} onClick={() => confirm.mutate({ id: c.id, present: true })}>It is here</Button>
              <Button size="small" disabled={confirm.isPending} aria-label={`${c.itemNumber} is not here`} onClick={() => confirm.mutate({ id: c.id, present: false })}>Not here</Button>
            </li>
          ))}
        </ul>
      </MessageBarBody>
    </MessageBar>
  );
}
