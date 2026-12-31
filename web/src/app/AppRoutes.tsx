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
import { ReportsPage } from '../features/reports/ReportsPage';
import { SitRepsPage } from '../features/staffing/SitRepsPage';
import { HotelsPage, StaffPage, VehiclesPage } from '../features/staffing/StaffingPages';
import { CurrentDrProvider } from '../features/disaster-responses/CurrentDrContext';
import { DisasterResponsesListPage } from '../features/disaster-responses/DisasterResponsesListPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { CaseSettingsPage, LogoSettingsPage, NamesSettingsPage, TileSettingsPage } from '../features/settings/SettingPages';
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
/** The built equipment screens. A DR user reaches all but missing stock (inside their assigned DRs). */
function equipmentRoutes(center: boolean) {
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
      {/* Outside places are vendors now; old links still land there. */}
      <Route path="vendor-returns" element={<Navigate to="/vendors" replace />} />
      {center && <Route path="missing-stock" element={<MissingStockPage />} />}
      <Route path="dr-team" element={<DrTeamPage />} />
    </>
  );
}

export function AppRoutes() {
  const { user, canSwitchRole, isAdmin } = useAuth();
  // A scoped user reaches the equipment screens only; every other route (and the administration data) is closed to them.
  if (isEquipmentOnlyRole(user.role)) {
    return (
      <CurrentDrProvider canViewAll={user.role === 'Logistics'} onlyCurrent={user.drOnly && canSwitchRole}>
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
    <CurrentDrProvider canViewAll={user.role === 'Admin'} onlyCurrent={user.drOnly && canSwitchRole}>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          {equipmentRoutes(true)}
          <Route path="staff" element={<StaffPage />} />
          <Route path="vehicles" element={<VehiclesPage />} />
          <Route path="hotels" element={<HotelsPage />} />
          <Route path="sitreps" element={<SitRepsPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="disaster-responses" element={<DisasterResponsesListPage />} />
          <Route path="settings" element={<SettingsPage />} />
          {isAdmin && <Route path="settings/tiles" element={<TileSettingsPage />} />}
          {isAdmin && <Route path="settings/cases" element={<CaseSettingsPage />} />}
          {isAdmin && <Route path="settings/logo" element={<LogoSettingsPage />} />}
          {isAdmin && <Route path="settings/names" element={<NamesSettingsPage />} />}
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
