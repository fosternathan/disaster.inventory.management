import { useState } from 'react';
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, MessageBar, MessageBarBody, Option, makeStyles, tokens,
} from '@fluentui/react-components';
import { ArrowDownRegular, ArrowUpRegular, ReOrderDotsVerticalRegular } from '@fluentui/react-icons';
import { Dropdown } from '../../components/Dropdown';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { byName, moved, type Orderable } from './order';

const useStyles = makeStyles({
  list: { listStyleType: 'none', margin: 0, padding: 0, flexShrink: 0 },
  row: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, borderTop: `1px solid ${tokens.colorNeutralStroke2}`, cursor: 'grab' },
  target: { boxShadow: `inset 0 2px 0 ${tokens.colorBrandStroke1}` },
  name: { flexGrow: 1, minWidth: 0, overflowWrap: 'anywhere' },
});

interface OrderDialogProps<K extends string> {
  lists: { key: K; label: string }[];
  initialList: K;
  /** A list's values in the order they have now. */
  valuesOf: (list: K) => Orderable[];
  isSaving: boolean;
  errorMessage?: string | null;
  onSave: (list: K, ids: number[]) => void;
  onClose: () => void;
}

/** Puts the values of one list in order, by dragging or with the arrows, which also work on a phone and from the keyboard. */
export function OrderDialog<K extends string>({ lists, initialList, valuesOf, isSaving, errorMessage, onSave, onClose }: OrderDialogProps<K>) {
  const styles = useStyles();
  const [list, setList] = useState(initialList);
  const [values, setValues] = useState(() => valuesOf(initialList));
  const [dragged, setDragged] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const move = (from: number, to: number) => setValues((v) => moved(v, from, to));
  const endDrag = () => { setDragged(null); setOver(null); };
  const changed = valuesOf(list).some((v, i) => v.id !== values[i]?.id);
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ width: 'min(560px, 95vw)', maxWidth: 'min(560px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>Change order</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {errorMessage && <MessageBar intent="error" style={{ flexShrink: 0 }}><MessageBarBody>{errorMessage}</MessageBarBody></MessageBar>}
            <Field label="Lookup">
              <Dropdown value={lists.find((l) => l.key === list)?.label ?? ''} selectedOptions={[list]}
                onOptionSelect={(_, d) => { if (!d.optionValue) return; setList(d.optionValue as K); setValues(valuesOf(d.optionValue as K)); }}>
                {lists.map((l) => <Option key={l.key} value={l.key}>{l.label}</Option>)}
              </Dropdown>
            </Field>
            <span>Drag a value, or use its arrows. Everyone sees the list in this order.</span>
            <div><Button size="small" disabled={values.length < 2} onClick={() => setValues((v) => [...v].sort(byName))}>Sort A to Z</Button></div>
            <ol className={styles.list} aria-label="Values in order">
              {/* No tooltips on the arrows: one would cover the arrow above, which is the next to be pressed. */}
              {values.map((v, i) => (
                <li key={v.id} className={`${styles.row} ${over === i && dragged !== null && dragged !== i ? styles.target : ''}`} draggable
                  onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(v.id)); setDragged(i); }}
                  onDragOver={(e) => { if (dragged === null) return; e.preventDefault(); setOver(i); }}
                  onDrop={(e) => { e.preventDefault(); if (dragged !== null) move(dragged, i); endDrag(); }}
                  onDragEnd={endDrag}>
                  <ReOrderDotsVerticalRegular aria-hidden />
                  <span className={styles.name}>{v.name}{v.isActive ? '' : ' (hidden)'}</span>
                  <Button aria-label={`Move ${v.name} up`} appearance="subtle" icon={<ArrowUpRegular />} disabledFocusable={i === 0} onClick={() => move(i, i - 1)} />
                  <Button aria-label={`Move ${v.name} down`} appearance="subtle" icon={<ArrowDownRegular />} disabledFocusable={i === values.length - 1} onClick={() => move(i, i + 1)} />
                </li>
              ))}
              {values.length === 0 && <li>This list is empty.</li>}
            </ol>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={!changed || isSaving} onClick={() => onSave(list, values.map((v) => v.id))}>Save order</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
