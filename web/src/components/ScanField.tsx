import { useState } from 'react';
import { Button, Field, Input } from '@fluentui/react-components';
import { CameraRegular } from '@fluentui/react-icons';
import { cameraAvailable } from '../offline/camera';
import { BarcodeScanner } from './BarcodeScanner';

/** A box a handheld scanner can type into (it ends with Enter), with the camera as the other way in. */
export function ScanField({ label, onScan }: { label: string; onScan: (value: string) => void }) {
  const [value, setValue] = useState('');
  const [camera, setCamera] = useState(false);
  const submit = (scanned: string) => {
    const number = scanned.trim();
    setValue('');
    if (number) onScan(number);
  };
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
      {camera && <BarcodeScanner onClose={() => setCamera(false)} onScan={(v) => { setCamera(false); submit(v); }} />}
      <Field label={label} style={{ flex: 1, minWidth: 200 }}>
        <Input
          autoComplete="off"
          value={value}
          onChange={(_, d) => setValue(d.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(value); } }}
          contentAfter={<Button appearance="transparent" size="small" disabled={!value.trim()} onClick={() => submit(value)}>Add</Button>}
        />
      </Field>
      {cameraAvailable() && <Button icon={<CameraRegular />} onClick={() => setCamera(true)}>Scan with camera</Button>}
    </div>
  );
}
