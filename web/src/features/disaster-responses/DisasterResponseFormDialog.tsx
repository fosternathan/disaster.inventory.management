import { useState, type ReactNode } from 'react';
import {
  Checkbox,
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTrigger,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Option,
  Tab,
  TabList,
  makeStyles,
} from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { Dropdown } from '../../components/Dropdown';
import { useLookupCategory } from '../lookups/lookups.api';
import { DisasterResponseUsersPanel } from './DisasterResponseUsersPanel';
import type { DisasterResponse, DisasterResponseStatus, UpsertDisasterResponse } from '../../api/types';

const useStyles = makeStyles({
  row: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
    gap: '8px 12px',
    alignItems: 'start',
    '@media (max-width: 600px)': { gridTemplateColumns: 'minmax(0, 1fr)', '& > *': { gridColumn: 'auto !important' } },
  },
  field: { minWidth: 0, '& .fui-Combobox, & .fui-Input': { minWidth: 0, width: '100%', boxSizing: 'border-box' } },
  surface: { width: 'min(900px, 95vw)', maxWidth: 'min(900px, 95vw)' },
  content: { display: 'flex', flexDirection: 'column', gap: '12px', width: '100%', minWidth: 0, minHeight: 'min(420px, 65vh)' },
  tabPanel: { display: 'flex', flexDirection: 'column', gap: '8px' },
});

export type DisasterResponseFormTab = 'details' | 'users';

const DR_NUMBER = /^\d{1,4}-\d{2}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const EMPTY_DISASTER_RESPONSE_FORM: UpsertDisasterResponse = {
  drNumber: '',
  name: '',
  status: 'Open',
  startDate: null,
  closeDate: null,
  mailingAddress: '',
  mailingCity: '',
  mailingState: '',
  mailingZip: '',
  locationAddress: '',
  locationAddress2: '',
  locationCity: '',
  locationState: '',
  locationZip: '',
  incomingFax: '',
  email: '',
  sitRepEmails: '',
  noRestock: false,
  restockStopDays: 0,
};

export function disasterResponseToFormValues(dr: DisasterResponse): UpsertDisasterResponse {
  return {
    rowVersion: dr.rowVersion,
    drNumber: dr.drNumber,
    name: dr.name,
    status: dr.status,
    startDate: dr.startDate ?? null,
    closeDate: dr.closeDate ?? null,
    mailingAddress: dr.mailingAddress,
    mailingCity: dr.mailingCity,
    mailingState: dr.mailingState,
    mailingZip: dr.mailingZip,
    locationAddress: dr.locationAddress,
    locationAddress2: dr.locationAddress2,
    locationCity: dr.locationCity,
    locationState: dr.locationState,
    locationZip: dr.locationZip,
    incomingFax: dr.incomingFax,
    email: dr.email ?? '',
    sitRepEmails: dr.sitRepEmails ?? '',
    noRestock: dr.noRestock ?? false,
    restockStopDays: dr.restockStopDays ?? 0,
  };
}

interface DisasterResponseFormDialogProps {
  /** Shown at the top of the dialog, e.g. the 'record was changed' banner. */
  notice?: ReactNode;
  mode: 'create' | 'edit';
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialValue: UpsertDisasterResponse;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onSubmit: (dto: UpsertDisasterResponse) => void;
  /** Edit mode only: enables the Users tab. */
  disasterResponseId?: number;
  initialTab?: DisasterResponseFormTab;
}

export function DisasterResponseFormDialog({
  notice, mode, open, onOpenChange, initialValue, isSubmitting, errorMessage, onSubmit, disasterResponseId, initialTab,
}: DisasterResponseFormDialogProps) {
  const styles = useStyles();
  const [form, setForm] = useState<UpsertDisasterResponse>(initialValue);
  const [selectedTab, setSelectedTab] = useState<DisasterResponseFormTab>(initialTab ?? 'details');
  const states = useLookupCategory('State');

  const set = <K extends keyof UpsertDisasterResponse>(key: K, value: UpsertDisasterResponse[K]) => setForm((f) => ({ ...f, [key]: value }));
  const numberValid = DR_NUMBER.test(form.drNumber.trim());
  const datesValid = !form.startDate || !form.closeDate || form.closeDate >= form.startDate;
  const emailValid = !form.email?.trim() || EMAIL.test(form.email.trim());
  const sitRepValid = (form.sitRepEmails ?? '').split(/[,;]/).every((a) => !a.trim() || EMAIL.test(a.trim()));
  const canSave = numberValid && form.name.trim().length > 0 && datesValid && emailValid && sitRepValid && !isSubmitting;
  const showUsers = mode === 'edit' && disasterResponseId !== undefined;

  const stateField = (label: string, key: 'mailingState' | 'locationState') => (
    <Field label={label} className={styles.field}>
      <Dropdown
        value={form[key] ?? ''}
        selectedOptions={form[key] ? [form[key]!] : []}
        onOptionSelect={(_, d) => set(key, d.optionValue ?? '')}
      >
        <Option value="">(none)</Option>
        {states.optionsFor(form[key]).map((s) => (
          <Option key={s.code} value={s.code} text={s.code}>{s.code} – {s.name}</Option>
        ))}
      </Dropdown>
    </Field>
  );

  return (
    <Dialog open={open} onOpenChange={(_, d) => onOpenChange(d.open)}>
      <DialogSurface className={styles.surface}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canSave) onSubmit({ ...form, drNumber: form.drNumber.trim(), name: form.name.trim() });
          }}
        >
          <DialogBody>
            <ThemedDialogTitle>{mode === 'create' ? 'New Disaster Response' : 'Edit Disaster Response'}</ThemedDialogTitle>
            <DialogContent className={styles.content}>
              {notice}
              {errorMessage && (
                <MessageBar intent="error">
                  <MessageBarBody>{errorMessage}</MessageBarBody>
                </MessageBar>
              )}
              {showUsers && (
                <TabList selectedValue={selectedTab} onTabSelect={(_, d) => setSelectedTab(d.value as DisasterResponseFormTab)}>
                  <Tab value="details">Details</Tab>
                  <Tab value="users">Users</Tab>
                </TabList>
              )}

              {selectedTab === 'details' && (
                <div className={styles.tabPanel}>
                  <div className={styles.row}>
                    <Field
                      label="DR Number"
                      required
                      className={styles.field}
                      hint="The number and two-digit fiscal year, for example 466-22."
                      validationMessage={form.drNumber && !numberValid ? 'Use the form 466-22.' : undefined}
                    >
                      <Input value={form.drNumber} onChange={(_, d) => set('drNumber', d.value)} />
                    </Field>
                    <Field label="Name" required className={styles.field} style={{ gridColumn: 'span 2' }}>
                      <Input value={form.name} maxLength={255} onChange={(_, d) => set('name', d.value)} />
                    </Field>
                    <Field label="Status" className={styles.field}>
                      <Dropdown
                        value={form.status}
                        selectedOptions={[form.status]}
                        onOptionSelect={(_, d) => d.optionValue && set('status', d.optionValue as DisasterResponseStatus)}
                      >
                        <Option value="Open">Open</Option>
                        <Option value="Closed">Closed</Option>
                      </Dropdown>
                    </Field>
                  </div>
                  <div className={styles.row}>
                    <Field label="Start date" className={styles.field}>
                      <Input type="date" value={form.startDate ?? ''} onChange={(_, d) => set('startDate', d.value || null)} />
                    </Field>
                    <Field label="Close date" className={styles.field} validationMessage={datesValid ? undefined : 'Cannot be before the start date.'}>
                      <Input type="date" value={form.closeDate ?? ''} onChange={(_, d) => set('closeDate', d.value || null)} />
                    </Field>
                    <Field label="DR email" className={styles.field} style={{ gridColumn: 'span 2' }} validationMessage={emailValid ? undefined : 'Enter a valid email address.'}>
                      <Input type="email" value={form.email ?? ''} maxLength={256} onChange={(_, d) => set('email', d.value)} />
                    </Field>
                  </div>
                  <div className={styles.row}>
                    <Field label="Mailing address" className={styles.field} style={{ gridColumn: 'span 4' }}>
                      <Input value={form.mailingAddress ?? ''} onChange={(_, d) => set('mailingAddress', d.value)} />
                    </Field>
                  </div>
                  <div className={styles.row}>
                    <Field label="City" className={styles.field}>
                      <Input value={form.mailingCity ?? ''} onChange={(_, d) => set('mailingCity', d.value)} />
                    </Field>
                    {stateField('State', 'mailingState')}
                    <Field label="Zip" className={styles.field}>
                      <Input value={form.mailingZip ?? ''} onChange={(_, d) => set('mailingZip', d.value)} />
                    </Field>
                    <Field label="Incoming fax" className={styles.field}>
                      <Input value={form.incomingFax ?? ''} onChange={(_, d) => set('incomingFax', d.value)} />
                    </Field>
                  </div>
                  <div className={styles.row}>
                    <Field label="Location address (where shipments arrive)" className={styles.field} style={{ gridColumn: 'span 3' }}>
                      <Input value={form.locationAddress ?? ''} onChange={(_, d) => set('locationAddress', d.value)} />
                    </Field>
                    <Field label="Address line 2" className={styles.field}>
                      <Input value={form.locationAddress2 ?? ''} onChange={(_, d) => set('locationAddress2', d.value)} />
                    </Field>
                  </div>
                  <div className={styles.row}>
                    <Field label="City" className={styles.field}>
                      <Input value={form.locationCity ?? ''} onChange={(_, d) => set('locationCity', d.value)} />
                    </Field>
                    {stateField('State', 'locationState')}
                    <Field label="Zip" className={styles.field}>
                      <Input value={form.locationZip ?? ''} onChange={(_, d) => set('locationZip', d.value)} />
                    </Field>
                  </div>
                  <div className={styles.row}>
                    <Field label="SitRep email addresses" className={styles.field} style={{ gridColumn: 'span 4' }} hint="Where situation reports are sent. Separate several with commas."
                      validationMessage={sitRepValid ? undefined : 'Each address must be a valid email.'}>
                      <Input value={form.sitRepEmails ?? ''} maxLength={1000} onChange={(_, d) => set('sitRepEmails', d.value)} />
                    </Field>
                    <Checkbox style={{ gridColumn: 'span 2' }} label="We will not be restocking this DR" checked={!!form.noRestock} onChange={(_, d) => set('noRestock', !!d.checked)} />
                    <Field label="Stop restock warnings (days before close)" style={{ gridColumn: 'span 2' }}>
                      <Input type="number" min={0} max={365} disabled={!!form.noRestock} value={String(form.restockStopDays ?? 0)}
                        onChange={(_, d) => set('restockStopDays', Math.min(365, Math.max(0, Math.floor(Number(d.value) || 0))))} />
                    </Field>
                  </div>
                </div>
              )}

              {selectedTab === 'users' && showUsers && <DisasterResponseUsersPanel disasterResponseId={disasterResponseId} />}
            </DialogContent>
            <DialogActions>
              <DialogTrigger disableButtonEnhancement>
                <Button appearance="secondary">Cancel</Button>
              </DialogTrigger>
              <Button appearance="primary" type="submit" disabled={!canSave}>
                {isSubmitting ? 'Saving…' : 'Save'}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
