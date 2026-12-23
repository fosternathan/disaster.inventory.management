import { Spinner, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { PeopleTeamRegular } from '@fluentui/react-icons';
import { PageHeader } from '../../components/PageHeader';
import { useRequiredDr } from '../equipment/NoCurrentDr';
import { DisasterResponseUsersPanel } from './DisasterResponseUsersPanel';
import { useDrAccess } from './disasterResponses.api';

/** The current DR's team: the DR Lead (or an Admin) adds and removes people and sets what each may do. Everyone else sees why not. */
export function DrTeamPage() {
  const { dr, notice } = useRequiredDr();
  const access = useDrAccess(dr?.id);

  return (
    <div>
      <PageHeader title="DR team" icon={<PeopleTeamRegular />} />
      {notice}
      {dr && access.isLoading && <Spinner label="Loading..." />}
      {dr && access.data && !access.data.canManageUsers && (
        <MessageBar intent="info"><MessageBarBody>Only an Admin or this DR's Lead can change who is on {dr.drNumber} and what they may do. Ask the DR Lead.</MessageBarBody></MessageBar>
      )}
      {dr && access.data?.canManageUsers && <DisasterResponseUsersPanel key={dr.id} disasterResponseId={dr.id} />}
    </div>
  );
}
