import { useState } from 'react';
import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, MessageBar, MessageBarBody, Option, Text } from '@fluentui/react-components';
import { useMutation } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { getErrorMessage } from '../../api/errors';
import type { ExpectedCase } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { Dropdown } from '../../components/Dropdown';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useItemTypes, useLocations } from '../equipment/equipment.api';
import { useCreateShipment } from './shipping.api';
import { readShipperFile, type ShipperLine } from './shipperFile';
import { LocationDropdown } from './shippingFields';

interface Preview { cases: ExpectedCase[]; unmapped: string[]; skipped: number; problems: string[] }
const SKIP = 'skip';

/** Reads a shipper's CSV file, shows what it would create, and makes the expected shipment from it. */
export function ImportDialog({ drId, onClose, onCreated }: { drId: number; onClose: () => void; onCreated: (id: number) => void }) {
  const locations = useLocations(drId).data ?? [];
  const types = useItemTypes().data ?? [];
  const role = useAuth().user?.role;
  const center = role === 'Admin' || role === 'FullAccess' || role === 'Logistics';
  const [fileName, setFileName] = useState('');
  const [lines, setLines] = useState<ShipperLine[]>([]);
  const [problem, setProblem] = useState('');
  const [toId, setToId] = useState<number | null>(null);
  const create = useCreateShipment(drId);
  const preview = useMutation({ mutationFn: async (rows: ShipperLine[]) => (await apiClient.post<Preview>(`/disaster-responses/${drId}/shipper-import/preview`, { lines: rows })).data });
  const map = useMutation({
    mutationFn: async (dto: { description: string; itemTypeId: number | null }) => { await apiClient.put(`/disaster-responses/${drId}/shipper-import/mappings`, dto); },
    onSuccess: () => preview.mutate(lines),
  });
  const warehouse = locations.find((l) => l.isLogisticsCenter);
  const found = preview.data;
  const ready = !!found && found.cases.length > 0 && found.unmapped.length === 0 && found.problems.length === 0 && toId !== null && !!warehouse;

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setProblem('');
    preview.reset();
    setFileName(file.name);
    try {
      const rows = readShipperFile(await file.text());
      setLines(rows);
      preview.mutate(rows);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'The file could not be read.');
    }
  };

  const error = problem || (preview.isError && getErrorMessage(preview.error)) || (map.isError && getErrorMessage(map.error)) || (create.isError && getErrorMessage(create.error));
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 'min(640px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>Import a shipper file</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {error && <MessageBar intent="error" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{error}</MessageBarBody></MessageBar>}
            <Field label="CSV file" hint="Columns: CaseNumber, TrackingNumber, ItemNumber, SerialNumber, Description">
              <input type="file" accept=".csv,text/csv" onChange={(e) => void choose(e.target.files?.[0])} />
            </Field>
            <LocationDropdown label="Arriving at" value={toId} locations={locations.filter((l) => !l.dateClosed && !l.isLogisticsCenter)} onChange={setToId} />
            {found && (
              <>
                <Text>{`${found.cases.length} case(s) with ${found.cases.reduce((n, c) => n + (c.items?.length ?? 0), 0)} item(s); ${found.skipped} line(s) left out.`}</Text>
                {found.cases.map((c) => <Text key={c.itemNumber}>{`${c.itemNumber}: ${(c.items ?? []).map((i) => i.itemNumber).join(', ')}`}</Text>)}
                {found.problems.map((p) => <MessageBar key={p} intent="warning" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{p}</MessageBarBody></MessageBar>)}
                {found.unmapped.length > 0 && !center && <MessageBar intent="warning" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{`Ask Logistics Fulfillment to say what these are: ${found.unmapped.join('; ')}`}</MessageBarBody></MessageBar>}
                {center && found.unmapped.map((description) => (
                  <Field key={description} label={`What is "${description}"?`}>
                    <Dropdown placeholder="Choose a type, or leave it out" disabled={map.isPending} selectedOptions={[]} value=""
                      onOptionSelect={(_, d) => d.optionValue && map.mutate({ description, itemTypeId: d.optionValue === SKIP ? null : Number(d.optionValue) })}>
                      <Option key={SKIP} value={SKIP} text="Do not import">Do not import</Option>
                      {types.filter((t) => t.isActive).map((t) => <Option key={t.id} value={String(t.id)} text={t.name}>{t.name} – {t.description}</Option>)}
                    </Dropdown>
                  </Field>
                ))}
              </>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={!ready || create.isPending}
              onClick={() => create.mutate({ fromLocationId: warehouse!.id, toLocationId: toId!, expectedCases: found!.cases, importFileName: fileName }, { onSuccess: (s) => onCreated(s.shipment.id) })}>
              Create shipment
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
