export type DisasterResponseStatus = 'Open' | 'Closed';

export interface DisasterResponse {
  noRestock?: boolean;
  restockStopDays?: number;
  id: number;
  /** The DR number and two-digit fiscal year, for example 466-22. */
  drNumber: string;
  name: string;
  status: DisasterResponseStatus;
  startDate?: string | null;
  closeDate?: string | null;
  mailingAddress: string;
  mailingCity: string;
  mailingState: string;
  mailingZip: string;
  locationAddress: string;
  locationAddress2: string;
  locationCity: string;
  locationState: string;
  locationZip: string;
  incomingFax: string;
  email?: string;
  sitRepEmails?: string;
  /** Number of users assigned to this Disaster Response. */
  userCount: number;
  createdAtUtc: string;
  createdBy: string;
  modifiedAtUtc: string;
  modifiedBy: string;
  /** The row version this record had when it was read; sent back so a save fails if someone else changed it meanwhile. */
  rowVersion?: string | null;
}

export interface UpsertDisasterResponse {
  noRestock?: boolean;
  restockStopDays?: number;
  drNumber: string;
  name: string;
  status: DisasterResponseStatus;
  startDate?: string | null;
  closeDate?: string | null;
  mailingAddress?: string;
  mailingCity?: string;
  mailingState?: string;
  mailingZip?: string;
  locationAddress?: string;
  locationAddress2?: string;
  locationCity?: string;
  locationState?: string;
  locationZip?: string;
  incomingFax?: string;
  email?: string;
  sitRepEmails?: string;
  rowVersion?: string | null;
}

export interface AppSetting {
  id: number;
  key: string;
  value: string;
  description: string | null;
  modifiedAtUtc: string;
  modifiedBy: string;
  /** Secret values (passwords, tokens) come back masked and are write-only. */
  isSecret?: boolean;
  /** Friendly name shown on the Settings page; falls back to `key`. */
  displayName?: string;
}

export interface TestDataAction {
  key: string;
  name: string;
  description: string;
  requiresCount: boolean;
}

export interface TestDataResult {
  message: string;
}

export interface AuditLogEntry {
  id: number;
  entityName: string;
  entityId: number;
  fieldName: string;
  oldValue: string | null;
  newValue: string | null;
  changeType: string;
  changedBy: string;
  changedAtUtc: string;
}

export type LookupCategory =
  | 'State' | 'ShippingCarrier' | 'SimCarrier' | 'ReturnMethod'
  | 'Activity' | 'FunctionalGroup' | 'PersonnelClass' | 'StaffPosition' | 'StaffingCategory' | 'VehicleColor' | 'DocumentType' | 'Accessory';

export interface LookupValue {
  id: number;
  category: LookupCategory;
  code: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  /** The app's logic depends on this value: it can be renamed but not hidden. */
  isRequired?: boolean;
}

export interface UpsertLookupValue {
  category: LookupCategory;
  code?: string | null;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

export type ItemStatus = 'InStock' | 'Issued' | 'InTransit' | 'ReturnedToVendor' | 'Missing';
export type CountOutcome = 'Found' | 'NotFound' | 'Unexpected';

export interface StaffPerson {
  id: number;
  firstName: string;
  lastName: string;
  memberNumber: string;
  email: string;
  phone: string;
  groupCode?: string;
  positionCode?: string;
  /** Set on the copy saved on the device, which keeps no addresses. */
  hasEmail?: boolean;
}

export interface CreateStaff {
  firstName: string;
  lastName: string;
  memberNumber?: string;
  email?: string;
  groupCode?: string;
  positionCode?: string;
}

/** Group, Activity and Position of the person equipment is issued to: the values and which go together. */
export interface Gap {
  groups: { code: string; name: string }[];
  activities: { code: string; name: string }[];
  positions: { code: string; name: string }[];
  combinations: { group: string; activity: string | null; position: string | null }[];
}

export interface IssueRecord {
  id: number;
  itemId: number;
  itemNumber: string;
  description: string;
  itemType: string;
  serialNumber: string;
  staffId: number | null;
  staffName: string;
  memberNumber: string;
  locationId: number;
  locationName: string;
  activityCode: string;
  groupCode?: string;
  positionCode?: string;
  assetNumber?: string;
  staffEmail?: string;
  issuedAtUtc: string;
  issuedBy: string;
  returnedAtUtc: string | null;
  returnedBy: string;
  accessories: string;
  comments: string;
}

export interface IssueItems {
  itemIds: number[];
  locationId: number;
  groupCode: string;
  activityCode?: string;
  positionCode?: string;
  staffId?: number;
  accessories?: string;
  itemAccessories?: Record<number, string[]>;
  comments?: string;
  requestId: string;
}

export interface ReturnItems {
  issueIds: number[];
  locationId: number;
  comments?: string;
}
export type ShipmentStatus = 'Draft' | 'InTransit' | 'PartlyReceived' | 'Received';

export interface Location {
  alsoOnDrIds?: number[] | null;
  contactEmail?: string;
  id: number;
  disasterResponseId: number | null;
  code: string;
  name: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  zipCode: string;
  parentLocationId: number | null;
  parentName: string | null;
  isSite: boolean;
  isLogisticsCenter: boolean;
  dateOpened: string | null;
  dateClosed: string | null;
  notes: string;
  itemCount: number;
  /** The DR number this location is on; null for a national location such as the warehouse. */
  drNumber?: string | null;
}

export interface UpsertLocation {
  alsoOnDrIds?: number[] | null;
  /** Needs warehouse access: create the location without a DR (a national location). */
  isNational?: boolean;
  /** Needs warehouse access, national locations only: this is a warehouse. */
  isWarehouse?: boolean;
  contactEmail?: string;
  code: string;
  name: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  parentLocationId?: number | null;
  isSite: boolean;
  dateOpened?: string | null;
  dateClosed?: string | null;
  notes?: string;
}

/** An internal vendor has no DR and every DR uses it; an external one belongs to the DR named, and only that DR sees it. */
export interface Vendor {
  id: number;
  disasterResponseId: number | null;
  drNumber: string | null;
  isInternal: boolean;
  code: string;
  companyName: string;
  addressLine1: string;
  city: string;
  state: string;
  zipCode: string;
  contactName: string;
  phone: string;
  email: string;
  isActive: boolean;
  canShipTo: boolean;
}

/** `isInternal` and `canShipTo` are sent only by people who may set them; left out, they stay as they are. */
export interface UpsertVendor {
  code: string;
  companyName: string;
  addressLine1?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  isActive: boolean;
  isInternal?: boolean;
  canShipTo?: boolean;
}

export interface ItemType {
  dashboardColor?: string;
  restockBelow?: number | null;
  /** What a new item of this type starts with, comma separated. */
  defaultAccessories?: string;
  lengthInches?: number | null;
  widthInches?: number | null;
  heightInches?: number | null;
  id: number;
  name: string;
  description: string;
  isCase: boolean;
  itemGroupId: number;
  itemGroupName: string;
  containerName: string | null;
  prefix: string;
  nameRequiredForIssue: boolean;
  isActive: boolean;
  validCaseTypeIds: number[];
  capacity?: number | null;
}

/** One thing that happened to an item: a change, an issue or return, a shipment or a count. */
export interface ItemEvent {
  atUtc: string;
  by: string;
  what: string;
  details: string;
  drNumber: string;
}

export interface InventoryItem {
  id: number;
  disasterResponseId: number;
  itemNumber: string;
  assetNumber: string;
  serialNumber: string;
  description: string;
  itemTypeId: number;
  itemTypeName: string;
  isCase: boolean;
  manufacturer: string;
  modelNumber: string;
  parentCaseId: number | null;
  parentCaseNumber: string | null;
  status: ItemStatus;
  locationId: number | null;
  locationName: string | null;
  vendorId: number | null;
  vendorName: string | null;
  purchasePrice: number | null;
  receivedVia: string;
  dateInStockUtc: string | null;
  isActive: boolean;
  childCount: number;
  createdAtUtc: string;
  createdBy: string;
  modifiedAtUtc: string;
  modifiedBy: string;
  rowVersion: string | null;
  /** The item is at the warehouse (the national Logistics Fulfillment Center, which is not on any Disaster Response). */
  inWarehouse?: boolean;
  /** False when the signed-in user may not edit or retire this item (a DR user, for an item in a warehouse). Absent means yes. */
  canModify?: boolean;
  canRetire?: boolean;
  maintenanceNote?: string;
  /** A case only: its seal has not been broken. */
  isSealed?: boolean;
  /** The number on that seal; empty when nobody recorded it. */
  sealNumber?: string;
  /** A case's own size inside, in inches. */
  lengthInches?: number | null;
  widthInches?: number | null;
  heightInches?: number | null;
  /** What goes with this item, comma separated. */
  accessories?: string;
}

/** One case's size inside, in inches; all three null takes the item type's. */
export interface CaseSize {
  lengthInches: number | null;
  widthInches: number | null;
  heightInches: number | null;
}

export interface UpsertInventoryItem {
  /** For a case only. */
  caseSize?: CaseSize;
  itemNumber: string;
  itemTypeId: number;
  assetNumber?: string;
  serialNumber?: string;
  description?: string;
  manufacturer?: string;
  modelNumber?: string;
  parentCaseId?: number | null;
  locationId?: number | null;
  vendorId?: number | null;
  purchasePrice?: number | null;
  receivedVia?: string;
  accessories?: string;
  rowVersion?: string | null;
}

export interface CountSession {
  id: number;
  locationId: number;
  locationName: string;
  name: string;
  startedAtUtc: string;
  completedAtUtc: string | null;
  expectedCount: number;
  foundCount: number;
  notFoundCount: number;
  unexpectedCount: number;
}

export interface CountLine {
  id: number;
  itemId: number | null;
  itemNumber: string | null;
  description: string | null;
  scannedNumber: string;
  outcome: CountOutcome;
}

export interface CountSessionDetail {
  session: CountSession;
  lines: CountLine[];
}

export interface Shipment {
  id: number;
  fromLocationId: number;
  fromName: string;
  toLocationId: number;
  toName: string;
  status: ShipmentStatus;
  isInbound: boolean;
  shippedAtUtc: string | null;
  receivedAtUtc: string | null;
  importFileName: string;
  caseCount: number;
  receivedCaseCount: number;
  itemCount: number;
  trackingNumbers: string;
  createdAtUtc: string;
  createdBy: string;
  /** Whether the signed-in role may receive this shipment (the API decides, by role and destination). Absent in older saved copies. */
  canReceive?: boolean;
  /** False for a shipment from the Logistics Fulfillment Center when the signed-in role may not pack or ship it. */
  canSend?: boolean;
  /** The DR the shipment belongs to (always set by the API; used by the All DRs view). */
  disasterResponseId?: number;
}

export interface ShipmentCaseItem {
  id: number;
  itemId: number;
  itemNumber: string;
  description: string;
  isReceived: boolean;
}

export interface ShipmentCase {
  id: number;
  caseItemId: number;
  caseItemNumber: string;
  description: string;
  trackingNumber: string;
  carrierCode: string;
  isShipped: boolean;
  isReceived: boolean;
  receivingNote: string;
  items: ShipmentCaseItem[];
}

export interface ShipmentDetail {
  shipment: Shipment;
  cases: ShipmentCase[];
}

export interface ShipmentCaseRef {
  shipmentId: number;
  shipmentCaseId: number;
  isReceived: boolean;
}

export interface ShipCase {
  caseItemId: number;
  trackingNumber?: string | null;
  carrierCode?: string | null;
}

export interface ExpectedItem {
  itemNumber: string;
  itemTypeId: number;
  serialNumber?: string | null;
}

export interface ExpectedCase {
  itemNumber: string;
  itemTypeId: number;
  trackingNumber?: string | null;
  carrierCode?: string | null;
  items?: ExpectedItem[];
}

/** The day it left and what was checked into each case. */
export interface ShipShipment {
  shipDate?: string;
  cases: { caseId: number; itemIds: number[]; leftOutIds: number[] }[];
}

/** A case on the shelf at the Logistics Fulfillment Center. */
export interface WarehouseCase {
  id: number;
  locationId: number;
  itemNumber: string;
  description: string;
  drNumber: string;
  itemCount: number;
}

export interface CreateShipment {
  importFileName?: string;
  shipDate?: string;
  fromLocationId: number;
  toLocationId: number;
  cases?: ShipCase[];
  expectedCases?: ExpectedCase[];
}

export interface CaseContent {
  isCase?: boolean;
  /** Whether it is small enough for the case it is offered to; null when a size is not recorded. */
  sizeFits?: boolean | null;
  id: number;
  itemNumber: string;
  description: string;
  serialNumber: string;
  assetNumber: string;
  status: string;
  maintenanceNote: string;
  typeName?: string;
  loose?: boolean;
}

export interface CaseDetail {
  parentCaseId?: number | null;
  parentCaseNumber?: string | null;
  id: number;
  itemNumber: string;
  description: string;
  serialNumber: string;
  status: string;
  locationId: number | null;
  locationName: string;
  atLogisticsCenter: boolean;
  isSealed: boolean;
  sealNumber?: string;
  isBox?: boolean;
  capacity?: number | null;
  spareCases?: number;
  lengthInches?: number | null;
  widthInches?: number | null;
  heightInches?: number | null;
  /** False when the signed-in user may not change its dimensions (a DR user, for national equipment). */
  canResize?: boolean;
  drNumber: string;
  items: CaseContent[];
}

export interface SetCaseContents {
  itemIds: number[];
  sealed: boolean;
  /** A new seal was put on (empty when it has no number). Left out, a seal that was not broken stays. */
  sealNumber?: string;
  unfoundAreMissing?: boolean;
  maintenance?: Record<number, string>;
  /** Opening: take the listed items out of the case. */
  unpack?: boolean;
}
