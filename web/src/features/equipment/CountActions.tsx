import { useState } from 'react';
import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, MessageBar, MessageBarBody, Option } from '@fluentui/react-components';
import { AddRegular, PrintRegular } from '@fluentui/react-icons';
import { Dropdown } from '../../components/Dropdown';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../api/errors';
import { useCanSeeScreen } from '../../app/useMyScreens';
import { downloadAnyCountSheet, downloadCountSheet, useCountSheetPlaces, useLocations, useStartCount } from './equipment.api';
import { CountWorkspace } from './CountWorkspace';

/**
 * Print a count sheet and start a count, for the Counts, Locations and Inventory headers. A count started here opens straight away.
 * Nothing shows for a role without View on Counts. `primary` is off where the header already has its own main button.
 * Admin, Full Access and Logistics Fulfillment print for any place, on any DR or none; `canStart` is off in the All DRs view,
 * where there is no one DR to count.
 */
export function CountActions({ drId, primary = false, canStart = true }: { drId: number; primary?: boolean; canStart?: boolean }) {
  const { canEditEquipment, user } = useAuth();
  const national = user?.role === 'Admin' || user?.role === 'FullAccess' || user?.role === 'Logistics';
  const canSee = useCanSeeScreen();
  // The same location choice serves both: starting a count, or printing the sheet to take to the shelf.
  const [choosing, setChoosing] = useState<'count' | 'sheet' | null>(null);
  const [locationId, setLocationId] = useState<number | null>(null);
  const [sheet, setSheet] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [openId, setOpenId] = useState<number | null>(null);
  const locations = useLocations(choosing ? drId : undefined);
  const start = useStartCount(drId);
  const anywhere = useCountSheetPlaces(national && choosing === 'sheet');
  // A count is of the chosen DR's locations; a sheet, for national staff, of any place.
  const places = choosing === 'sheet' && national
    ? (anywhere.data ?? []).map((p) => ({ ...p, on: p.drNumber ? `DR ${p.drNumber}` : 'Not on a DR' }))
    : (locations.data ?? []).filter((l) => !l.isLogisticsCenter && !l.dateClosed).map((l) => ({ ...l, on: '' }));

  const choose = (what: 'count' | 'sheet') => { start.reset(); setSheet('idle'); setLocationId(null); setChoosing(what); };
  const print = (location: number) => {
    setSheet('busy');
    (national ? downloadAnyCountSheet(location) : downloadCountSheet(drId, location)).then(() => { setSheet('idle'); setChoosing(null); }, () => setSheet('failed'));
  };

  if (!canSee('/counts') || (!canStart && !national)) return null;
  return (
    <>
      <Button icon={<PrintRegular />} onClick={() => choose('sheet')}>Print count sheet</Button>
      {canStart && canEditEquipment && <Button appearance={primary ? 'primary' : 'secondary'} icon={<AddRegular />} onClick={() => choose('count')}>New count</Button>}

      <Dialog open={choosing !== null} onOpenChange={(_, d) => !d.open && setChoosing(null)}>
        <DialogSurface style={{ maxWidth: 'min(480px, 95vw)' }}>
          <DialogBody>
            <ThemedDialogTitle>{choosing === 'sheet' ? 'Print count sheet' : 'New count'}</ThemedDialogTitle>
            <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {start.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(start.error)}</MessageBarBody></MessageBar>}
              {sheet === 'failed' && <MessageBar intent="error"><MessageBarBody>The count sheet could not be made.</MessageBarBody></MessageBar>}
              <Field label="Location to count" required>
                <Dropdown
                  value={places.find((l) => l.id === locationId)?.name ?? ''}
                  selectedOptions={locationId ? [String(locationId)] : []}
                  onOptionSelect={(_, d) => setLocationId(d.optionValue ? Number(d.optionValue) : null)}
                >
                  {places.map((l) => <Option key={l.id} value={String(l.id)} text={l.name}>{`${l.code} – ${l.name} (${l.itemCount})${l.on && ` · ${l.on}`}`}</Option>)}
                </Dropdown>
              </Field>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setChoosing(null)}>Cancel</Button>
              {choosing === 'sheet'
                ? <Button appearance="primary" disabled={!locationId || sheet === 'busy'} onClick={() => locationId && print(locationId)}>Download PDF</Button>
                : <Button appearance="primary" disabled={!locationId || start.isPending} onClick={() => locationId && start.mutate({ locationId }, { onSuccess: (d) => { setChoosing(null); setOpenId(d.session.id); } })}>Start</Button>}
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>

      {openId !== null && <CountWorkspace drId={drId} countId={openId} onClose={() => setOpenId(null)} />}
    </>
  );
}
