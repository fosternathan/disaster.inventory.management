import { useState } from 'react';
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Option,
} from '@fluentui/react-components';
import { Dropdown } from '../../components/Dropdown';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { getErrorMessage } from '../../api/errors';
import { useItemTypes, useSetItemTypeDashboard } from '../equipment/equipment.api';

/** Gives an item type its colour on the dashboard and the stock level below which a DR is told to restock. */
export function DashboardTypesDialog({ onClose }: { onClose: () => void }) {
  const types = useItemTypes().data ?? [];
  const save = useSetItemTypeDashboard();
  const [form, setForm] = useState<{ id: number; color: string; level: string } | null>(null);
  const pick = (id: number) => {
    const t = types.find((x) => x.id === id);
    save.reset();
    setForm(t ? { id, color: t.dashboardColor ?? '', level: t.restockBelow ? String(t.restockBelow) : '' } : null);
  };
  const level = form?.level.trim() ? Number(form.level) : null;
  const levelValid = level === null || (Number.isInteger(level) && level >= 1 && level <= 10000);
  const watched = types.filter((t) => t.dashboardColor || t.restockBelow);

  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ width: 'min(520px, 95vw)', maxWidth: 'min(520px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>Item colours and restock levels</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {save.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
            {save.isSuccess && <MessageBar intent="success"><MessageBarBody>Saved.</MessageBarBody></MessageBar>}
            {watched.length > 0 && <div>On the dashboard now: {watched.map((t) => t.name).join(', ')}</div>}
            <Field label="Item type">
              <Dropdown value={types.find((t) => t.id === form?.id)?.name ?? ''} selectedOptions={form ? [String(form.id)] : []} onOptionSelect={(_, d) => pick(Number(d.optionValue))}>
                {types.map((t) => <Option key={t.id} value={String(t.id)} text={t.name}>{t.name}</Option>)}
              </Dropdown>
            </Field>
            {form && (
              <>
                <Field label="Colour">
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input type="color" aria-label="Colour" value={form.color || '#808080'} onChange={(e) => setForm({ ...form, color: e.target.value })} />
                    <span>{form.color || 'None'}</span>
                    {form.color && <Button size="small" onClick={() => setForm({ ...form, color: '' })}>No colour</Button>}
                  </div>
                </Field>
                <Field label="Restock when fewer than" hint="In stock on a DR. Leave empty for no warning."
                  validationMessage={levelValid ? undefined : 'A whole number from 1 to 10000.'}>
                  <Input type="number" min={1} value={form.level} onChange={(_, d) => setForm({ ...form, level: d.value })} />
                </Field>
              </>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Close</Button>
            <Button appearance="primary" disabled={!form || !levelValid || save.isPending} onClick={() => form && save.mutate({ id: form.id, color: form.color, restockBelow: level })}>Save</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
