import { Body1, Caption1, MessageBar, MessageBarBody, Spinner, Subtitle1, makeStyles, tokens } from '@fluentui/react-components';
import { ConfirmationsNotice } from '../missing/ConfirmationsNotice';
import { PageHeader } from '../../components/PageHeader';
import { DisasterResponseStatusPill } from '../../components/Pills';
import { useCurrentDr } from '../disaster-responses/CurrentDrContext';
import { useDisasterResponses } from '../disaster-responses/disasterResponses.api';
import { Overview } from './Overview';

const useStyles = makeStyles({
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    padding: '16px',
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow4,
    maxWidth: '640px',
    marginBottom: '16px',
  },
  row: { display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' },
});

/** The landing screen: which Disaster Response the equipment screens are working in, and the dashboard. */
export function HomePage() {
  const styles = useStyles();
  const { isLoading, isError } = useDisasterResponses();
  const currentDr = useCurrentDr();
  const current = currentDr?.current ?? null;

  return (
    <div>
      <PageHeader title="Home" />
      <ConfirmationsNotice />
      {isLoading && <Spinner label="Loading..." />}
      {isError && (
        <MessageBar intent="error">
          <MessageBarBody>Couldn't load your Disaster Responses. Is the API running?</MessageBarBody>
        </MessageBar>
      )}
      {!isLoading && !isError && !current && (
        <MessageBar intent="warning">
          <MessageBarBody>You are not assigned to a Disaster Response yet. Ask an administrator to add you to one.</MessageBarBody>
        </MessageBar>
      )}
      {current && (
        <div className={styles.card}>
          <Caption1>Working in</Caption1>
          <div className={styles.row}>
            <Subtitle1>{current.drNumber} {current.name}</Subtitle1>
            <DisasterResponseStatusPill status={current.status} />
          </div>
          {(current.locationCity || current.locationState) && (
            <Body1>{[current.locationAddress, current.locationCity, current.locationState, current.locationZip].filter(Boolean).join(', ')}</Body1>
          )}
          {currentDr && currentDr.options.length > 1 && <Caption1>Change the Disaster Response from the box at the top of the page.</Caption1>}
        </div>
      )}
      {!isLoading && !isError && <Overview />}
    </div>
  );
}
