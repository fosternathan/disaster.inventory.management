import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';
import { findSnapshotByTracking, isNetworkError, saveSnapshot } from '../../offline/offlineStore';
import { trackingCandidates } from '../../offline/trackingCandidates';
import type { CreateShipment, Shipment, ShipmentCaseRef, ShipmentDetail, ShipmentStatus, ShipShipment, WarehouseCase } from '../../api/types';

// Keyed by the Disaster Response, like the other equipment queries.
const base = (drId: number) => `/disaster-responses/${drId}/shipments`;

export function useShipments(drId: number | undefined, status?: ShipmentStatus) {
  return useQuery({
    queryKey: ['shipments', drId, status ?? null],
    enabled: drId !== undefined,
    queryFn: async () => (await apiClient.get<Shipment[]>(base(drId!), { params: { status } })).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

/** Shipments across every DR the user can reach (the header's All DRs view); each carries its DR id. */
export function useAllDrsShipments(enabled: boolean, status?: ShipmentStatus) {
  return useQuery({
    queryKey: ['shipments', 'all', status ?? null],
    enabled,
    queryFn: async () => (await apiClient.get<Shipment[]>('/shipments', { params: { status } })).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

/** Loads a shipment and keeps a copy on this device, so a box that is on its way can still be received with no signal. */
export async function fetchShipmentDetail(drId: number, id: number): Promise<ShipmentDetail> {
  const detail = (await apiClient.get<ShipmentDetail>(`${base(drId)}/${id}`)).data;
  saveSnapshot(drId, detail);
  return detail;
}

export function useShipment(drId: number, id: number | null) {
  return useQuery({
    queryKey: ['shipments', drId, 'detail', id],
    enabled: id !== null,
    queryFn: () => fetchShipmentDetail(drId, id!),
  });
}

/** The cases the Logistics Fulfillment Center has on its shelf, for those who may send them. */
export function useWarehouseCases(drId: number, enabled: boolean) {
  return useQuery({
    queryKey: ['shipments', drId, 'warehouse'],
    enabled,
    queryFn: async () => (await apiClient.get<WarehouseCase[]>(`${base(drId)}/warehouse-cases`)).data,
  });
}

/** Shipping changes where items are, so inventory, locations and counts refresh with it. */
function useInvalidateShipping(drId: number) {
  const queryClient = useQueryClient();
  return () => Promise.all(['shipments', 'inventory', 'locations', 'counts'].map((key) => queryClient.invalidateQueries({ queryKey: [key, drId] })));
}

export function useCreateShipment(drId: number) {
  const invalidate = useInvalidateShipping(drId);
  return useMutation({
    mutationFn: async (dto: CreateShipment) => (await apiClient.post<ShipmentDetail>(base(drId), dto)).data,
    onSuccess: invalidate,
  });
}

export function useSetTracking(drId: number, shipmentId: number) {
  const invalidate = useInvalidateShipping(drId);
  return useMutation({
    mutationFn: async ({ caseId, trackingNumber, carrierCode }: { caseId: number; trackingNumber: string; carrierCode: string }) =>
      (await apiClient.put<ShipmentDetail>(`${base(drId)}/${shipmentId}/cases/${caseId}/tracking`, { trackingNumber, carrierCode })).data,
    onSuccess: invalidate,
  });
}

export function useShip(drId: number) {
  const invalidate = useInvalidateShipping(drId);
  return useMutation({
    mutationFn: async ({ shipmentId, ...dto }: ShipShipment & { shipmentId: number }) => (await apiClient.post<ShipmentDetail>(`${base(drId)}/${shipmentId}/ship`, dto)).data,
    onSuccess: invalidate,
  });
}

export function useSetShipDate(drId: number, shipmentId: number) {
  const invalidate = useInvalidateShipping(drId);
  return useMutation({
    mutationFn: async (shipDate: string) => (await apiClient.put<ShipmentDetail>(`${base(drId)}/${shipmentId}/ship-date`, { shipDate })).data,
    onSuccess: invalidate,
  });
}

export async function receiveCase(drId: number, shipmentId: number, { caseId, ...body }: { caseId: number; receivedItemIds: number[]; note?: string }) {
  return (await apiClient.post<ShipmentDetail>(`${base(drId)}/${shipmentId}/cases/${caseId}/receive`, body)).data;
}

export function useReceiveCase(drId: number, shipmentId: number) {
  const invalidate = useInvalidateShipping(drId);
  return useMutation({
    // Fail at once with no signal (the screen then queues the receipt) instead of waiting for the network to return.
    networkMode: 'always',
    mutationFn: async ({ caseId, receivedItemIds, note }: { caseId: number; receivedItemIds: number[]; note?: string }) =>
      (await apiClient.post<ShipmentDetail>(`${base(drId)}/${shipmentId}/cases/${caseId}/receive`, { receivedItemIds, note })).data,
    onSuccess: invalidate,
  });
}

export function useCancelShipment(drId: number) {
  const invalidate = useInvalidateShipping(drId);
  return useMutation({
    mutationFn: async (id: number) => apiClient.delete(`${base(drId)}/${id}`),
    onSuccess: invalidate,
  });
}

/**
 * Looks up the case a scanned tracking number belongs to. A label can encode more than the tracking number, so the usual
 * variants are tried in turn. With no signal it searches the shipments saved on this device.
 */
export async function findByTracking(drId: number, number: string): Promise<ShipmentCaseRef | null> {
  const candidates = trackingCandidates(number);
  try {
    for (const candidate of candidates) {
      try {
        return (await apiClient.get<ShipmentCaseRef>(`${base(drId)}/by-tracking`, { params: { number: candidate } })).data;
      } catch (e) {
        if ((e as { response?: { status?: number } }).response?.status !== 404) throw e;
      }
    }
    return null;
  } catch (e) {
    if (!isNetworkError(e)) throw e;
    for (const candidate of candidates) {
      const hit = findSnapshotByTracking(drId, candidate);
      if (hit) return hit;
    }
    return null;
  }
}

/** Saves the list of what is in a shipment as a PDF, to print and put in the box. */
export async function downloadPackingList(drId: number, shipmentId: number) {
  const response = await apiClient.get<Blob>(`${base(drId)}/${shipmentId}/packing-list`, { responseType: 'blob' });
  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = /filename="?([^";]+)/.exec(String(response.headers['content-disposition'] ?? ''))?.[1] ?? 'packing-list.pdf';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** The shipment as a shipper file (CSV), in the columns the import reads. */
export async function downloadShipperFile(drId: number, shipmentId: number) {
  const response = await apiClient.get<Blob>(`${base(drId)}/${shipmentId}/shipper-file`, { responseType: 'blob' });
  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = /filename="?([^";]+)/.exec(String(response.headers['content-disposition'] ?? ''))?.[1] ?? 'shipper-file.csv';
  link.click();
  URL.revokeObjectURL(url);
}

export interface DrDestination { id: number; code: string; name: string; drNumber: string }

/** Places on other DRs a case can be sent straight to. Only asked for by those who may send that way. */
export function useOtherDrDestinations(drId: number, enabled: boolean) {
  return useQuery({
    queryKey: ['shipments', drId, 'other-dr-destinations'],
    enabled: enabled && drId > 0,
    queryFn: async () => (await apiClient.get<DrDestination[]>(`/disaster-responses/${drId}/shipments/other-dr-destinations`)).data,
  });
}
