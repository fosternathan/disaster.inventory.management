import type { Role } from './AuthContext';

/** The roles that work the equipment screens only: a DR user (their assigned DRs) and Logistics Fulfillment staff (every DR). */
export const isEquipmentOnlyRole = (role: Role) => role === 'DrUser' || role === 'Logistics';
