import {
  Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, MessageBar, MessageBarBody, Spinner, makeStyles, tokens,
} from '@fluentui/react-components';
import { DocumentTextRegular, EditRegular, PrintRegular, SendRegular } from '@fluentui/react-icons';
import { useMutation } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { getErrorMessage } from '../../api/errors';
import { useAuth } from '../../auth/AuthContext';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { SitRepTiles } from '../stock-tiles/SitRepTiles';
import { RecordPage, type FieldSpec, type Row } from './RecordPage';
import { downloadSitRep, sendSitRep, useSendSitRep, useSitRep, useSitRepFigures, type SitRepSection } from './sitreps.api';

const useStyles = makeStyles({
  title: { margin: '0 0 4px', fontSize: tokens.fontSizeBase400, fontWeight: tokens.fontWeightSemibold },
  section: { marginBottom: '16px' },
  text: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  content: { display: 'flex', flexDirection: 'column', gap: '12px' },
  figures: { borderTop: `1px solid ${tokens.colorNeutralStroke2}`, paddingTop: '12px' },
});

/** The date where the user is: in the evening it is already tomorrow in UTC. */
export function localToday(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function Sections({ sections }: { sections: SitRepSection[] }) {
  const styles = useStyles();
  return sections.map((s) => (
    <section key={s.title} className={styles.section}>
      <h3 className={styles.title}>{s.title}</h3>
      <div className={styles.text}>{s.lines.join('\n')}</div>
    </section>
  ));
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
            {report.data && <div><Sections sections={report.data.sections} />{row.createdBy ? `Written by ${row.createdBy}` : ''}</div>}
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
  const styles = useStyles();
  const fresh = !row || Boolean(form.refreshFigures);
  const figures = useSitRepFigures(drId, String(form.reportDate ?? ''), fresh);
  return (
    <div className={styles.figures}>
      {row && (
        <Checkbox label="Replace the staff and equipment in this report with what they are now" checked={Boolean(form.refreshFigures)}
          onChange={(_, d) => set('refreshFigures', Boolean(d.checked))} />
      )}
      {fresh && <p>These are added to the report when you save it. The staff come from the arrival and departure dates on the Staff screen.</p>}
      {fresh && figures.isLoading && <Spinner label="Counting staff and equipment..." />}
      {fresh && figures.isError && <MessageBar intent="error" layout="multiline"><MessageBarBody>{getErrorMessage(figures.error)}</MessageBarBody></MessageBar>}
      {fresh && figures.data && <Sections sections={figures.data} />}
    </div>
  );
}

const long = (key: string, label: string, hint?: string): FieldSpec => ({ key, label, hint, type: 'long', max: 4000, rows: 4 });
const column = (key: string, header: string, size?: number): ColumnDef<Row> => ({ id: key, accessorFn: (r) => r[key] ?? '', header, ...(size ? { size } : {}) });

export function SitRepsPage() {
  return (
    <RecordPage
      above={(drId) => <SitRepTiles drId={drId} />}
      title="SitReps" noun="report" path="sitreps" icon={<DocumentTextRegular />} canDelete
      name={(r) => `report of ${r.reportDate}`}
      blank={() => ({ reportDate: localToday(), summary: '', planned: '', problems: '', staffNotes: '', staffingNeeds: '', inventoryNeeds: '' })}
      rowAction={{ label: 'Send', icon: <SendRegular />, run: (drId, r) => sendSitRep(drId, r.id, String(r.reportDate)) }}
      view={(p) => <SitRepDialog {...p} />}
      belowFields={(p) => <FiguresInForm {...p} />}
      fields={[
        { key: 'reportDate', label: 'Date', type: 'date', required: true },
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
