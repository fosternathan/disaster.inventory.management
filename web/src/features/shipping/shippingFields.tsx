import { Field, Option } from '@fluentui/react-components';
import { Dropdown } from '../../components/Dropdown';
import type { Location } from '../../api/types';
import { useLookupCategory } from '../lookups/lookups.api';

export const CARRIER_FALLBACK = { FedEx: 'FedEx', Ups: 'UPS', Usps: 'USPS', Other: 'Other' };
export const wide = { width: 'min(900px, 96vw)', maxWidth: 'min(900px, 96vw)' } as const;
/** Today as a date input writes it, in this device's time zone. */
export const today = () => new Date().toLocaleDateString('en-CA');
export const openLocations = (locations: Location[]) => locations.filter((l) => !l.dateClosed);

export function CarrierDropdown({ value, onChange, label = 'Carrier' }: { value: string; onChange: (code: string) => void; label?: string }) {
  const carriers = useLookupCategory('ShippingCarrier', CARRIER_FALLBACK);
  return (
    <Field label={label}>
      <Dropdown value={carriers.labelFor(value)} selectedOptions={value ? [value] : []} onOptionSelect={(_, d) => onChange(d.optionValue ?? '')}>
        {carriers.optionsFor(value).map((c) => <Option key={c.code} value={c.code} text={c.name}>{c.name}</Option>)}
      </Dropdown>
    </Field>
  );
}

export function LocationDropdown({ label, value, locations, onChange }: { label: string; value: number | null; locations: Location[]; onChange: (id: number | null) => void }) {
  return (
    <Field label={label} required>
      <Dropdown
        value={locations.find((l) => l.id === value)?.name ?? ''}
        selectedOptions={value ? [String(value)] : []}
        onOptionSelect={(_, d) => onChange(d.optionValue ? Number(d.optionValue) : null)}
      >
        {locations.map((l) => <Option key={l.id} value={String(l.id)} text={l.name}>{l.code} – {l.name}</Option>)}
      </Dropdown>
    </Field>
  );
}
