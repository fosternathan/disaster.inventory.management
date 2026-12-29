import { Body1, MessageBar, MessageBarBody, MessageBarTitle } from '@fluentui/react-components';
import { SettingsColor } from '@fluentui/react-icons';
import { PageHeader } from '../../components/PageHeader';
import { useAuth } from '../../auth/AuthContext';
import { AppSettingsCard } from './AppSettingsCard';
import { HeaderLogoCard } from './HeaderLogoCard';
import { CustomizeCard } from './CustomizeCard';
import { StockTilesCard } from '../stock-tiles/StockTilesCard';
export function SettingsPage() {
  const { isAdmin } = useAuth();

  if (!isAdmin) {
    return (
      <div>
        <PageHeader title="Settings" icon={<SettingsColor />} />
        <MessageBar intent="warning">
          <MessageBarBody>
            <MessageBarTitle>Admin access required</MessageBarTitle>
            <Body1>Switch to the Admin role to view settings.</Body1>
          </MessageBarBody>
        </MessageBar>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Settings" icon={<SettingsColor />} />
      <div style={{ width: '100%' }}>
        <HeaderLogoCard />
        <StockTilesCard />
        <CustomizeCard />
        <AppSettingsCard />
      </div>
    </div>
  );
}
