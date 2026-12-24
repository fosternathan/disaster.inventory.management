import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Option,
} from '@fluentui/react-components';
import { PrintRegular } from '@fluentui/react-icons';
import { code128 } from '../../components/code128';
import { Dropdown } from '../../components/Dropdown';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import type { InventoryItem } from '../../api/types';
import './labels.css';

const LAYOUTS = {
  sheet: { name: 'Letter sheet, 30 labels (Avery 5160)', perPage: 30, page: '8.5in 11in' },
  single: { name: 'Label printer, one 2.25 x 1.25 in label each', perPage: 1, page: '2.25in 1.25in' },
} as const;
type Layout = keyof typeof LAYOUTS;
const SAVED = 'dims.labelLayout';
const savedLayout = (): Layout => (localStorage.getItem(SAVED) === 'single' ? 'single' : 'sheet');

function Barcode({ text }: { text: string }) {
  const code = code128(text);
  if (!code) return <span className="label-nobar">No barcode for this number</span>;
  return (
    <svg className="label-bars" viewBox={`0 0 ${code.width} 1`} preserveAspectRatio="none" role="img" aria-label={`Barcode ${text}`} shapeRendering="crispEdges"
      style={{ maxWidth: `${code.width * 0.015}in` }}>
      {code.bars.map(([x, width]) => <rect key={x} x={x} width={width} height={1} />)}
    </svg>
  );
}

function Label({ item }: { item: InventoryItem }) {
  return (
    <div className="label">
      <Barcode text={item.itemNumber} />
      <div className="label-number">{item.itemNumber}</div>
      <div className="label-text">{item.description || item.itemTypeName}{item.serialNumber ? ` · S/N ${item.serialNumber}` : ''}</div>
    </div>
  );
}

/** Preview and print a barcode label for each item. The barcode holds the item number, which every scan box here accepts. */
export function LabelPrintDialog({ items, onClose }: { items: InventoryItem[]; onClose: () => void }) {
  const [layout, setLayout] = useState<Layout>(savedLayout);
  const { perPage, page } = LAYOUTS[layout];
  // A part-used sheet: leave the places already peeled off blank. Not saved, since the next sheet is usually different.
  const [start, setStart] = useState('1');
  const first = layout === 'sheet' ? Math.min(Math.max(Math.trunc(Number(start)) || 1, 1), perPage) : 1;
  const places: (InventoryItem | null)[] = [...Array<null>(first - 1).fill(null), ...items];
  const pages = Array.from({ length: Math.ceil(places.length / perPage) }, (_, i) => places.slice(i * perPage, (i + 1) * perPage));
  const unprintable = items.filter((i) => !code128(i.itemNumber));

  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 'min(640px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>Print barcode labels</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Field label="Labels to print on">
              <Dropdown value={LAYOUTS[layout].name} selectedOptions={[layout]}
                onOptionSelect={(_, d) => { const next = (d.optionValue ?? 'sheet') as Layout; setLayout(next); localStorage.setItem(SAVED, next); }}>
                {Object.entries(LAYOUTS).map(([key, l]) => <Option key={key} value={key}>{l.name}</Option>)}
              </Dropdown>
            </Field>
            {layout === 'sheet' && (
              <Field label="Start at label" hint="For a part-used sheet. Count across, then down: 1 is top left, 4 starts the second row." style={{ maxWidth: 260 }}>
                <Input type="number" min={1} max={perPage} value={start} onChange={(_, d) => setStart(d.value)} />
              </Field>
            )}
            <span>{items.length} label{items.length === 1 ? '' : 's'}{layout === 'sheet' ? ` on ${pages.length} sheet${pages.length === 1 ? '' : 's'}` : ''}. In the print window, set the scale to 100%.</span>
            {unprintable.length > 0 && (
              <MessageBar intent="warning" layout="multiline" style={{ flexShrink: 0 }}>
                <MessageBarBody>{unprintable.map((i) => i.itemNumber).join(', ')} holds characters a barcode cannot, so only the number prints.</MessageBarBody>
              </MessageBar>
            )}
            <div className="label-preview">{items.map((i) => <Label key={i.id} item={i} />)}</div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Close</Button>
            <Button appearance="primary" icon={<PrintRegular />} onClick={() => window.print()}>Print</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
      {/* Outside the app's page, so printing shows the labels and nothing else. */}
      {createPortal(
        <div className={`label-print label-print-${layout}`}>
          <style>{`@page { size: ${page}; margin: 0; }`}</style>
          {pages.map((onPage, n) => <div className="label-page" key={n}>{onPage.map((i, at) => (i ? <Label key={i.id} item={i} /> : <div className="label label-blank" key={`blank-${at}`} />))}</div>)}
        </div>,
        document.body,
      )}
    </Dialog>
  );
}
