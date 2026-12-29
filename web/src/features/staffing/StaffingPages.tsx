import { Spinner } from '@fluentui/react-components';
import { useQuery } from '@tanstack/react-query';
import { BuildingRegular, DocumentTextRegular, PeopleRegular, SendRegular, VehicleCarRegular } from '@fluentui/react-icons';
import type { ColumnDef } from '@tanstack/react-table';
import type { Gap } from '../../api/types';
import { gapChoices } from '../issue/gap';
import { apiClient } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { useCurrentDr } from '../disaster-responses/CurrentDrContext';
import { SitRepTiles } from '../stock-tiles/SitRepTiles';
import { RecordPage, type Row } from './RecordPage';

interface Named { code: string; name: string }
type Options = Gap & { classes: Named[]; categories: Named[] };

const column = (key: string, header: string): ColumnDef<Row> => ({ id: key, accessorFn: (r) => r[key] ?? '', header });
const yesNo = (key: string, header: string): ColumnDef<Row> => ({ id: key, accessorFn: (r) => (r[key] ? 'Yes' : 'No'), header });
const today = () => new Date().toISOString().slice(0, 10);
const choices = (list: Named[] = []) => list.map((v) => ({ value: v.code, label: v.name }));

interface LodgingChoices { enabled: boolean; hotels: { lodgingHotelId: number; name: string; city: string }[]; problem: string | null }
/** Marks a choice that is a Lodging Management hotel, not yet one of this DR's own. */
const LODGING = 'lodging:';

/** A list the staff form chooses from, shared with that list's own page. */
function useLookup<T>(drId: number | undefined, path: string) {
  return useQuery({ queryKey: ['staffing', drId, path], enabled: drId !== undefined, queryFn: async () => (await apiClient.get<T>(`/disaster-responses/${drId}/${path}`)).data });
}

export function StaffPage() {
  const drId = useCurrentDr()?.current?.id;
  // Who can sign in is access, which only an Admin changes.
  const { isAdmin } = useAuth();
  const lookups = [useLookup<Options>(drId, 'roster/options'), useLookup<Row[]>(drId, 'hotels'), useLookup<Row[]>(drId, 'vehicles')] as const;
  // Asked for separately: another system may be slow or down, and the page does not wait for it.
  const lodging = useLookup<LodgingChoices>(drId, 'hotels/lodging').data;
  const options = lookups[0].data;
  const hotels = lookups[1].data ?? [];
  const vehicles = lookups[2].data ?? [];
  const hotelChoices = hotels.map((h) => ({ value: String(h.id), label: String(h.name) }));
  const allHotelChoices = [
    ...hotelChoices,
    ...(lodging?.hotels ?? []).map((h) => ({ value: `${LODGING}${h.lodgingHotelId}`, label: `${h.name}${h.city ? `, ${h.city}` : ''} (from Lodging)` })),
  ];
  const vehicleChoices = vehicles.map((v) => ({ value: String(v.id), label: `${v.make} ${v.model} (${v.plateNumber})` }));
  const nameOf = (list: Named[] | undefined, code: unknown) => list?.find((v) => v.code === code)?.name ?? String(code ?? '');
  const labelOf = (list: { value: string; label: string }[], id: unknown) => list.find((c) => c.value === String(id))?.label ?? '';
  // Activity depends on the group and position on both, the same as when issuing. A saved value stays listed even if it no longer fits.
  const gapList = (field: 'activities' | 'positions') => (form: Record<string, unknown>) => {
    if (!options) return [];
    const current = String(form[field === 'activities' ? 'activityCode' : 'positionCode'] ?? '');
    const offered = gapChoices(options, String(form.groupCode ?? ''), String(form.activityCode ?? ''), String(form.positionCode ?? ''))[field];
    const kept = current && !offered.some((v) => v.code === current) ? options[field].filter((v) => v.code === current) : [];
    return choices([...offered, ...kept]);
  };
  // The grid keeps each row's values as first worked out, so wait for the names they are made from.
  if (drId !== undefined && lookups.some((l) => l.isLoading)) return <Spinner label="Loading staff..." />;
  return (
    <RecordPage
      title="Staff" noun="person" path="roster" icon={<PeopleRegular />}
      name={(r) => `${r.firstName} ${r.lastName}`}
      blank={() => ({ firstName: '', lastName: '', memberNumber: '', email: '', phone: '', groupCode: '', activityCode: '', positionCode: '', personnelClassCode: '', staffingCategoryCode: '', arrivedOn: today(), departedOn: null, hotelId: null, vehicleId: null, canSignIn: false })}
      fields={[
        { key: 'firstName', label: 'First name', required: true, max: 100 },
        { key: 'lastName', label: 'Last name', required: true, max: 100 },
        { key: 'memberNumber', label: 'Member number', max: 20 },
        { key: 'email', label: 'Email', max: 256 },
        { key: 'phone', label: 'Phone', max: 30 },
        { key: 'groupCode', label: 'Group', type: 'choice', choices: choices(options?.groups), clears: ['activityCode', 'positionCode'] },
        { key: 'activityCode', label: 'Activity', type: 'choice', choices: gapList('activities'), clears: ['positionCode'], needs: 'groupCode' },
        { key: 'positionCode', label: 'Position', type: 'choice', choices: gapList('positions'), needs: 'groupCode' },
        { key: 'personnelClassCode', label: 'Personnel class', type: 'choice', choices: choices(options?.classes) },
        { key: 'staffingCategoryCode', label: 'Staffing category', type: 'choice', choices: choices(options?.categories) },
        { key: 'arrivedOn', label: 'Arrived', type: 'date' },
        { key: 'departedOn', label: 'Departed', type: 'date' },
        { key: 'hotelId', label: 'Hotel', type: 'choice', choices: allHotelChoices, hint: lodging?.problem ?? undefined,
          picked: (form) => (form.lodgingHotelId ? `${LODGING}${form.lodgingHotelId}` : String(form.hotelId ?? '')),
          pick: (value) => value.startsWith(LODGING)
            ? { hotelId: null, lodgingHotelId: Number(value.slice(LODGING.length)) }
            : { hotelId: value ? Number(value) : null, lodgingHotelId: null } },
        { key: 'vehicleId', label: 'Vehicle', type: 'choice', numeric: true, choices: vehicleChoices },
        ...(isAdmin ? [{ key: 'canSignIn', label: 'Can sign in to this DR (needs their email)', type: 'check' as const }] : []),
      ]}
      columns={[
        { id: 'name', accessorFn: (r) => `${r.lastName}, ${r.firstName}`, header: 'Name' },
        column('memberNumber', 'Member number'),
        { id: 'group', accessorFn: (r) => nameOf(options?.groups, r.groupCode), header: 'Group' },
        { id: 'activity', accessorFn: (r) => nameOf(options?.activities, r.activityCode), header: 'Activity' },
        { id: 'position', accessorFn: (r) => nameOf(options?.positions, r.positionCode), header: 'Position' },
        { id: 'hotel', accessorFn: (r) => labelOf(hotelChoices, r.hotelId), header: 'Hotel' },
        { id: 'vehicle', accessorFn: (r) => labelOf(vehicleChoices, r.vehicleId), header: 'Vehicle' },
        column('phone', 'Phone'),
        column('email', 'Email'),
        column('arrivedOn', 'Arrived'),
        column('departedOn', 'Departed'),
        column('itemsOut', 'Items out'),
        yesNo('canSignIn', 'Signs in'),
      ]}
    />
  );
}

export function HotelsPage() {
  const rules = useLookup<{ canAddAndChange: boolean; reason: string | null }>(useCurrentDr()?.current?.id, 'hotels/rules');
  // Waits, so the buttons do not appear and then go away.
  if (rules.isLoading) return <Spinner label="Loading hotels..." />;
  return (
    <RecordPage
      locked={rules.data?.reason ?? undefined}
      title="Hotels" noun="hotel" path="hotels" icon={<BuildingRegular />} canDelete
      name={(r) => String(r.name)}
      blank={() => ({ name: '', addressLine1: '', city: '', state: '', phone: '' })}
      fields={[
        { key: 'name', label: 'Name', required: true, max: 100 },
        { key: 'addressLine1', label: 'Street', max: 100 },
        { key: 'city', label: 'City', max: 100 },
        { key: 'state', label: 'State', max: 2 },
        { key: 'phone', label: 'Phone', max: 30 },
      ]}
      columns={[column('name', 'Name'), column('addressLine1', 'Street'), column('city', 'City'), column('state', 'State'), column('phone', 'Phone'), column('guests', 'Staff lodged'),
        { id: 'source', accessorFn: (r) => (r.fromLodging ? 'Lodging Management' : 'Entered here'), header: 'Source' }]}
    />
  );
}

export function VehiclesPage() {
  return (
    <RecordPage
      title="Vehicles" noun="vehicle" path="vehicles" icon={<VehicleCarRegular />} canDelete
      name={(r) => `${r.make} ${r.plateNumber}`}
      blank={() => ({ make: '', model: '', colorCode: '', plateNumber: '', plateState: '', keyNumber: '', hasGasCard: false, isRedCross: false, rentalLocation: '' })}
      fields={[
        { key: 'make', label: 'Make', required: true, max: 50 },
        { key: 'model', label: 'Model', max: 50 },
        { key: 'colorCode', label: 'Color', max: 50 },
        { key: 'plateNumber', label: 'Plate number', required: true, max: 20 },
        { key: 'plateState', label: 'Plate state', max: 2 },
        { key: 'keyNumber', label: 'Key number', max: 20 },
        { key: 'hasGasCard', label: 'Has a gas card', type: 'check' },
        { key: 'isRedCross', label: 'Organization vehicle', type: 'check' },
        { key: 'rentalLocation', label: 'Rented from', max: 100 },
      ]}
      columns={[column('make', 'Make'), column('model', 'Model'), column('plateNumber', 'Plate'), column('plateState', 'State'), column('keyNumber', 'Key'), yesNo('hasGasCard', 'Gas card'), yesNo('isRedCross', 'Organization'), column('rentalLocation', 'Rented from'), column('drivers', 'Assigned to')]}
    />
  );
}

export function SitRepsPage() {
  return (
    <RecordPage
      above={(drId) => <SitRepTiles drId={drId} />}
      title="SitReps" noun="report" path="sitreps" icon={<DocumentTextRegular />} canDelete
      name={(r) => `report of ${r.reportDate}`}
      blank={() => ({ reportDate: today(), summary: '' })}
      rowAction={{
        label: 'Send', icon: <SendRegular />,
        run: async (drId, r) => {
          const { to } = (await apiClient.post<{ to: string[] }>(`/disaster-responses/${drId}/sitreps/${r.id}/email`)).data;
          return `Sent the ${String(r.reportDate)} report to ${to.join(', ')}.`;
        },
      }}
      fields={[
        { key: 'reportDate', label: 'Date', type: 'date', required: true },
        { key: 'summary', label: 'Report', type: 'long', required: true, max: 4000 },
      ]}
      columns={[column('reportDate', 'Date'), { ...column('summary', 'Report'), size: 520 }, column('createdBy', 'Written by')]}
    />
  );
}
