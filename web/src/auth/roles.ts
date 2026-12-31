import type { AuthUser, Role } from './AuthContext';

/** The roles that work the equipment screens only: a DR user (their assigned DRs) and Logistics Fulfillment staff (every DR). */
export const isEquipmentOnlyRole = (role: Role) => role === 'DrUser' || role === 'Logistics';

/**
 * Works the Logistics Fulfillment Center's side: warehouses, internal vendors, and equipment on any DR. Full Access that an Admin has made DR
 * only does not. The API decides; this only leaves out what it would refuse.
 */
export const isCenterRole = (user: Pick<AuthUser, 'role' | 'drOnly'> | undefined) =>
  !!user && !user.drOnly && (user.role === 'Admin' || user.role === 'FullAccess' || user.role === 'Logistics');
