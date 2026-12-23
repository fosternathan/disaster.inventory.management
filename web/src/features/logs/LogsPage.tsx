import { Tab, TabList, type SelectTabData, type SelectTabEvent } from '@fluentui/react-components';
import { DocumentBulletListRegular, ShieldKeyholeRegular } from '@fluentui/react-icons';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/PageHeader';
import { useAuth } from '../../auth/AuthContext';
import { AuditLogsPage } from '../audit-logs/AuditLogsPage';
import { SecurityLogsPage } from './SecurityLogsPage';

type LogTab = 'audit' | 'security';

const TABS: { value: LogTab; label: string; adminOnly: boolean }[] = [
  { value: 'audit', label: 'Audit Logs', adminOnly: true },
  { value: 'security', label: 'Security Logs', adminOnly: true },
];

/**
 * The Logs screen. Admins see the Audit Logs and Security Logs.
 * The open tab is kept in the address (?tab=audit | security) so a link can open a specific log.
 */
export function LogsPage() {
  const { isAdmin } = useAuth();
  const [params, setParams] = useSearchParams();
  const visible = TABS.filter((t) => isAdmin || !t.adminOnly);

  const requested = params.get('tab') as LogTab | null;
  const current = visible.find((t) => t.value === requested)?.value ?? visible[0]?.value;

  const select = (_: SelectTabEvent, data: SelectTabData) => {
    setParams({ tab: String(data.value) }, { replace: true });
  };

  return (
    <div>
      <PageHeader title="Logs" icon={<DocumentBulletListRegular />} />
      {visible.length > 1 && (
        <TabList selectedValue={current} onTabSelect={select} style={{ marginBottom: 16 }}>
          {visible.map((t) => (
            <Tab key={t.value} value={t.value} icon={tabIcon(t.value)}>
              {t.label}
            </Tab>
          ))}
        </TabList>
      )}
      {current === 'audit' && <AuditLogsPage embedded />}
      {current === 'security' && <SecurityLogsPage />}
    </div>
  );
}

function tabIcon(tab: LogTab) {
  if (tab === 'audit') return <DocumentBulletListRegular />;
  return <ShieldKeyholeRegular />;
}
