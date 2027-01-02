import { MessageBar, MessageBarBody, Spinner } from '@fluentui/react-components';
import { getErrorMessage } from '../../api/errors';
import { useCaseSeals } from './cases.api';

// The API sends UTC times without a zone, which the browser would otherwise take for local time.
const when = (utc: string) => new Date(/(Z|[+-]\d\d:\d\d)$/.test(utc) ? utc : `${utc}Z`).toLocaleString();
const by = (who: string) => (who ? ` by ${who}` : '');

/** Every seal a case has had: its number, who put it on and when, and when it was broken. */
export function SealHistory({ drId, caseId }: { drId: number; caseId: number }) {
  const seals = useCaseSeals(drId, caseId);
  if (seals.isLoading) return <Spinner size="tiny" label="Loading..." />;
  if (seals.isError) return <MessageBar intent="error" layout="multiline"><MessageBarBody>{getErrorMessage(seals.error)}</MessageBarBody></MessageBar>;
  if (!seals.data?.length) return <span>No seal has been recorded for this case.</span>;
  return (
    <ul aria-label="Seals" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
      {seals.data.map((s, i) => (
        <li key={i} style={{ padding: '8px 0', borderTop: i ? '1px solid var(--colorNeutralStroke2)' : undefined, overflowWrap: 'anywhere' }}>
          <strong>{s.number ? `Seal ${s.number}` : 'Seal with no number recorded'}</strong>
          <div style={{ color: 'var(--colorNeutralForeground3)' }}>{s.sealedAtUtc ? `Recorded ${when(s.sealedAtUtc)}${by(s.sealedBy)}` : 'On the case before seals were recorded'}</div>
          <div style={{ color: 'var(--colorNeutralForeground3)' }}>{s.brokenAtUtc ? `Broken or replaced ${when(s.brokenAtUtc)}${by(s.brokenBy)}` : 'On the case now'}</div>
        </li>
      ))}
    </ul>
  );
}
