import type { CountOutcome, DisasterResponse, DisasterResponseStatus, ItemStatus, ShipmentStatus } from './types';

export function formatDisasterResponse({ drNumber, name }: Pick<DisasterResponse, 'drNumber' | 'name'>): string {
  return `${drNumber} ${name}`;
}

export const DISASTER_RESPONSE_STATUS_LABELS: Record<DisasterResponseStatus, string> = {
  Open: 'Open',
  Closed: 'Closed',
};

// Pill (Badge) colors for every status / type shown in a grid. One place so a status looks the same on every screen.
export type PillColor = 'brand' | 'success' | 'warning' | 'danger' | 'informative' | 'severe' | 'subtle';

export const DISASTER_RESPONSE_STATUS_COLORS: Record<DisasterResponseStatus, PillColor> = {
  Open: 'success',
  Closed: 'subtle',
};

export const ITEM_STATUS_LABELS: Record<ItemStatus, string> = {
  InStock: 'In stock',
  Issued: 'Issued',
  InTransit: 'In transit',
  ReturnedToVendor: 'Returned to vendor',
  Missing: 'Missing',
};

export const ITEM_STATUS_COLORS: Record<ItemStatus, PillColor> = {
  InStock: 'success',
  Issued: 'brand',
  InTransit: 'warning',
  ReturnedToVendor: 'subtle',
  Missing: 'danger',
};

export const COUNT_OUTCOME_LABELS: Record<CountOutcome, string> = {
  Found: 'Found',
  NotFound: 'Not found',
  Unexpected: 'Unexpected',
};

export const COUNT_OUTCOME_COLORS: Record<CountOutcome, PillColor> = {
  Found: 'success',
  NotFound: 'danger',
  Unexpected: 'warning',
};

export const SHIPMENT_STATUS_LABELS: Record<ShipmentStatus, string> = {
  Draft: 'Being packed',
  InTransit: 'In transit',
  PartlyReceived: 'Partly received',
  Received: 'Received',
};

export const SHIPMENT_STATUS_COLORS: Record<ShipmentStatus, PillColor> = {
  Draft: 'informative',
  InTransit: 'brand',
  PartlyReceived: 'warning',
  Received: 'success',
};
