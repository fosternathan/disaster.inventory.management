import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { isEquipmentOnlyRole } from '../auth/roles';
import { AppShell } from './AppShell';
import { HomePage } from '../features/home/HomePage';
import { InventoryPage } from '../features/equipment/InventoryPage';
import { LocationsPage } from '../features/equipment/LocationsPage';
import { VendorsPage } from '../features/equipment/VendorsPage';
import { CountsPage } from '../features/equipment/CountsPage';
import { ShippingPage } from '../features/shipping/ShippingPage';
import { IssueReturnPage } from '../features/issue/IssueReturnPage';
import { DrTeamPage } from '../features/disaster-responses/DrTeamPage';
import { MissingStockPage } from '../features/missing/MissingStockPage';
import { VendorReturnsPage } from '../features/vendor-returns/VendorReturnsPage';
import { PlannedScreen } from '../features/planned/PlannedScreen';
import { CurrentDrProvider } from '../features/disaster-responses/CurrentDrContext';
import { DisasterResponsesListPage } from '../features/disaster-responses/DisasterResponsesListPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { TestDataPage } from '../features/settings/TestDataPage';
import { LookupsPage } from '../features/lookups/LookupsPage';
import { CaseContentsPage } from '../features/equipment/CaseContentsPage';
import { UsersPage } from '../features/users/UsersPage';
import { LogsPage } from '../features/logs/LogsPage';
import { ResetSettingsPage } from '../features/settings/ResetSettingsPage';
import { AuditLogsPage } from '../features/audit-logs/AuditLogsPage';

/**
 * Screens the rebuild has not reached yet. They show in the navigation from the first release so the whole app is visible;
 * each is replaced by its real page in the phase named here (see docs/web-app-plan.html).
 */
const PLANNED: { path: string; title: string; phase: number; summary: string }[] = [
  { path: 'staff', title: 'Staff', phase: 6, summary: 'Disaster staff, their assignments and qualifications.' },
  { path: 'vehicles', title: 'Vehicles', phase: 6, summary: 'Vehicles assigned to the Disaster Response.' },
  { path: 'hotels', title: 'Hotels', phase: 6, summary: 'Hotels used by the Disaster Response.' },
  { path: 'sitreps', title: 'SitReps', phase: 6, summary: 'Situation reports for the Disaster Response.' },
  { path: 'reports', title: 'Reports', phase: 5, summary: 'Dashboards and the printed reports of the legacy Access app.' },
];

/** The built equipment screens. A DR user reaches all but vendor returns (inside their assigned DRs). */
function equipmentRoutes(vendorReturns: boolean) {
  return (
    <>
      <Route path="inventory" element={<InventoryPage />} />
      <Route path="locations" element={<LocationsPage />} />
      <Route path="vendors" element={<VendorsPage />} />
      <Route path="counts" element={<CountsPage />} />
      <Route path="shipping-receiving" element={<ShippingPage />} />
      {/* Cases are opened from Inventory; old links still land there. */}
      <Route path="cases" element={<Navigate to="/inventory" replace />} />
      <Route path="issue-return" element={<IssueReturnPage />} />
      {vendorReturns && <Route path="vendor-returns" element={<VendorReturnsPage />} />}
      {vendorReturns && <Route path="missing-stock" element={<MissingStockPage />} />}
      <Route path="dr-team" element={<DrTeamPage />} />
    </>
  );
}

function plannedRoutes() {
  return PLANNED.map((p) => (
    <Route key={p.path} path={p.path} element={<PlannedScreen title={p.title} phase={p.phase} summary={p.summary} />} />
  ));
}

export function AppRoutes() {
  const { user } = useAuth();
  // A scoped user reaches the equipment screens only; every other route (and the administration data) is closed to them.
  if (isEquipmentOnlyRole(user.role)) {
    return (
      <CurrentDrProvider canViewAll={user.role === 'Logistics'}>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<HomePage />} />
            {equipmentRoutes(user.role === 'Logistics')}
            <Route path="reset-settings" element={<ResetSettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </CurrentDrProvider>
    );
  }
  return (
    <CurrentDrProvider canViewAll={user.role === 'Admin'}>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          {equipmentRoutes(true)}
          {plannedRoutes()}
          <Route path="disaster-responses" element={<DisasterResponsesListPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="logs" element={<LogsPage />} />
          <Route path="reset-settings" element={<ResetSettingsPage />} />
          <Route path="audit-logs" element={<AuditLogsPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="lookups" element={<LookupsPage />} />
          <Route path="case-contents" element={<CaseContentsPage />} />
          <Route path="test-data" element={<TestDataPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </CurrentDrProvider>
  );
}
