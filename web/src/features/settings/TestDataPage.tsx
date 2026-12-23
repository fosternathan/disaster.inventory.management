import { Body1, MessageBar, MessageBarBody, MessageBarTitle } from '@fluentui/react-components';
import { DatabaseRegular } from '@fluentui/react-icons';
import { PageHeader } from '../../components/PageHeader';
import { useAuth } from '../../auth/AuthContext';
import { TestDataCard } from './TestDataCard';

/** Admin-only data resets; the menu item and the card only appear in local/Test environments. */
export function TestDataPage() {
  const { isAdmin } = useAuth();

  return (
    <div>
      <PageHeader title="Test and Training Data" icon={<DatabaseRegular />} />
      {isAdmin ? (
        <div style={{ width: '100%' }}>
          <TestDataCard />
        </div>
      ) : (
        <MessageBar intent="warning">
          <MessageBarBody>
            <MessageBarTitle>Admin access required</MessageBarTitle>
            <Body1>Switch to the Admin role to reset test and training data.</Body1>
          </MessageBarBody>
        </MessageBar>
      )}
    </div>
  );
}
