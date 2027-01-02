import type { ReactNode } from 'react';
import {
  Accordion, AccordionHeader, AccordionItem, AccordionPanel, Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, MessageBar, MessageBarBody, Spinner, makeStyles, tokens,
} from '@fluentui/react-components';
import { DocumentTextRegular, EditRegular, PrintRegular, SendRegular } from '@fluentui/react-icons';
import { useMutation } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { getErrorMessage } from '../../api/errors';
import { useAuth } from '../../auth/AuthContext';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useRememberedSetFilter } from '../../components/useRememberedFilter';
import { SitRepTiles } from '../stock-tiles/SitRepTiles';
import { RecordPage, type FieldSpec, type Row } from './RecordPage';
import { downloadSitRep, sendSitRep, useSendSitRep, useSitRep, useSitRepFigures, type SitRepSection } from './sitreps.api';

const useStyles = makeStyles({
  title: { fontWeight: tokens.fontWeightSemibold },
  page: { marginBottom: '16px' },
  text: { paddingBottom: '8px', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  content: { display: 'flex', flexDirection: 'column', gap: '12px' },
  problem: { margin: '8px 0' },
});

/** The date where the user is: in the evening it is already tomorrow in UTC. */
export function localToday(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** "Equipment on 12/31/2026" is the same section on another day, so what is closed is remembered without the date. */
const sectionKey = (title: string) => title.replace(/ on \d.*$/, '');

/** Sections that open and close by their headings. The ones a person closes stay closed for them in this place, next time too. */
function Sections({ place, sections, last }: { place: 'page' | 'report' | 'form'; sections: SitRepSection[]; last?: { title: string; content: ReactNode } }) {
  const styles = useStyles();
  const [closed, setClosed] = useRememberedSetFilter<string>('sitreps', `closed-${place}`, new Set());
  const all = [
    ...sections.map((s) => ({ title: s.title, content: <div className={styles.text}>{s.lines.join('\n')}</div> as ReactNode })),
    ...(last ? [last] : []),
  ];
  const keys = all.map((s) => sectionKey(s.title));
  return (
    <Accordion multiple collapsible openItems={keys.filter((k) => !closed.has(k))}
      onToggle={(_, d) => {
        const open = new Set(d.openItems as string[]);
        setClosed(new Set([...[...closed].filter((k) => !keys.includes(k)), ...keys.filter((k) => !open.has(k))]));
      }}>
      {all.map((s) => (
        <AccordionItem key={s.title} value={sectionKey(s.title)}>
          <AccordionHeader as="h3"><span className={styles.title}>{s.title}</span></AccordionHeader>
          <AccordionPanel>{s.content}</AccordionPanel>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

/** What is on the way, who is here and what equipment there is, as of now, above the list of reports. */
function Now({ drId }: { drId: number }) {
  const styles = useStyles();
  const figures = useSitRepFigures(drId, localToday(), true);
  return (
    <div className={styles.page}>
      {figures.isError && <MessageBar intent="error" layout="multiline" className={styles.problem}><MessageBarBody>{`Couldn't load the staff and shipments. ${getErrorMessage(figures.error)}`}</MessageBarBody></MessageBar>}
      {/* The tiles say what equipment there is. */}
      <Sections place="page" last={{ title: 'Equipment', content: <SitRepTiles drId={drId} /> }}
        sections={(figures.data ?? []).filter((s) => sectionKey(s.title) !== 'Equipment')} />
    </div>
  );
}

/** A filed report, to read, print or email. */
function SitRepDialog({ drId, row, onClose, onEdit }: { drId: number; row: Row; onClose: () => void; onEdit?: () => void }) {
  const styles = useStyles();
  const { canEditEquipment } = useAuth();
  const report = useSitRep(drId, row.id);
  const send = useSendSitRep(drId);
  const print = useMutation({ mutationFn: () => downloadSitRep(drId, row.id) });
  const failed = report.error ?? send.error ?? print.error;
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ width: 'min(820px, 95vw)', maxWidth: 'min(820px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>{`SitRep of ${row.reportDate}`}</ThemedDialogTitle>
          <DialogContent className={styles.content}>
            {failed && <MessageBar intent="error" layout="multiline"><MessageBarBody>{getErrorMessage(failed)}</MessageBarBody></MessageBar>}
            {send.isSuccess && <MessageBar intent="success" layout="multiline"><MessageBarBody>{send.data}</MessageBarBody></MessageBar>}
            {report.isLoading && <Spinner label="Loading the report..." />}
            {report.data && <div><Sections place="report" sections={report.data.sections} />{row.createdBy ? `Written by ${row.createdBy}` : ''}</div>}
          </DialogContent>
          <DialogActions fluid>
            <Button icon={<PrintRegular />} disabled={print.isPending} onClick={() => print.mutate()}>Print</Button>
            {canEditEquipment && <Button icon={<SendRegular />} disabled={send.isPending} onClick={() => send.mutate({ id: row.id, reportDate: String(row.reportDate) })}>Send</Button>}
            {onEdit && <Button icon={<EditRegular />} onClick={onEdit}>Edit</Button>}
            <Button appearance="primary" onClick={onClose}>Close</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

/** The staff and equipment the app adds by itself: taken when a report is filed, and again only when asked. */
function FiguresInForm({ drId, row, form, set }: { drId: number; row: Row | null; form: Record<string, unknown>; set: (key: string, value: unknown) => void }) {
  const fresh = !row || Boolean(form.refreshFigures);
  const figures = useSitRepFigures(drId, String(form.reportDate ?? ''), fresh);
  return (
    <div>
      {row && (
        <Checkbox label="Replace the staff and equipment in this report with what they are now" checked={Boolean(form.refreshFigures)}
          onChange={(_, d) => set('refreshFigures', Boolean(d.checked))} />
      )}
      {fresh && <p>These are added to the report when you save it. The staff come from the arrival and departure dates on the Staff screen.</p>}
      {fresh && figures.isLoading && <Spinner label="Counting staff and equipment..." />}
      {fresh && figures.isError && <MessageBar intent="error" layout="multiline"><MessageBarBody>{getErrorMessage(figures.error)}</MessageBarBody></MessageBar>}
      {fresh && figures.data && <Sections place="form" sections={figures.data} />}
    </div>
  );
}

const long = (key: string, label: string, hint?: string): FieldSpec => ({ key, label, hint, type: 'long', max: 4000, rows: 4, collapsible: true });
const column = (key: string, header: string, size?: number): ColumnDef<Row> => ({ id: key, accessorFn: (r) => r[key] ?? '', header, ...(size ? { size } : {}) });

export function SitRepsPage() {
  return (
    <RecordPage
      above={(drId) => <Now drId={drId} />}
      title="SitReps" noun="report" path="sitreps" icon={<DocumentTextRegular />} canDelete
      name={(r) => `report of ${r.reportDate}`}
      blank={() => ({ reportDate: localToday(), summary: '', planned: '', problems: '', staffNotes: '', staffingNeeds: '', inventoryNeeds: '' })}
      rowAction={{ label: 'Send', icon: <SendRegular />, run: (drId, r) => sendSitRep(drId, r.id, String(r.reportDate)) }}
      view={(p) => <SitRepDialog {...p} />}
      fields={[
        { key: 'reportDate', label: 'Date', type: 'date', required: true, after: (p) => <FiguresInForm {...p} /> },
        { ...long('summary', 'What happened since the last report'), required: true },
        long('planned', 'What is being planned'),
        long('problems', 'Problems and concerns'),
        long('staffNotes', 'Staff notes', 'Who is here, coming and leaving is added for you.'),
        long('staffingNeeds', 'Staffing needs'),
        long('inventoryNeeds', 'Anticipated inventory needs'),
      ]}
      columns={[
        column('reportDate', 'Date'), column('summary', 'What happened', 360), column('planned', 'Being planned', 260),
        column('staffingNeeds', 'Staffing needs', 220), column('inventoryNeeds', 'Inventory needs', 220), column('createdBy', 'Written by'),
      ]}
    />
  );
}
