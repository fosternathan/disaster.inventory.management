import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { ThemedDialogTitle } from './ThemedDialogTitle';

interface DetectedBarcode { rawValue: string }
interface BarcodeDetectorLike { detect(source: CanvasImageSource): Promise<DetectedBarcode[]> }
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

// Shipping labels use Code 128 (FedEx, UPS, USPS), Code 39 and ITF; QR and Data Matrix cover our own item labels.
const FORMATS = ['code_128', 'code_39', 'itf', 'ean_13', 'upc_a', 'qr_code', 'data_matrix'];

/**
 * Reads a barcode with the device camera. Uses the browser's built-in detector where there is one (Chrome on Android) and a
 * bundled reader elsewhere (Safari on iPhone), which is loaded only when the camera is first opened.
 */
export function BarcodeScanner({ onScan, onClose }: { onScan: (value: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  // The camera must not restart when the parent re-renders, so the latest callback is read through a ref.
  const onScanRef = useRef(onScan);
  useEffect(() => { onScanRef.current = onScan; });

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let stopZxing: (() => void) | null = null;
    let timer: number | undefined;
    const found = (value: string) => { if (!stopped && value) { stopped = true; onScanRef.current(value); } };

    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (stopped) return;
        const el = video.current!;
        el.srcObject = stream;
        el.setAttribute('playsinline', 'true');
        await el.play();
        const Native = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
        if (Native) {
          const detector = new Native({ formats: FORMATS });
          const tick = async () => {
            if (stopped) return;
            try {
              const hits = await detector.detect(el);
              if (hits[0]) { found(hits[0].rawValue); return; }
            } catch { /* a frame that can't be read is skipped */ }
            timer = window.setTimeout(() => void tick(), 250);
          };
          void tick();
        } else {
          const { BrowserMultiFormatReader } = await import('@zxing/browser');
          const reader = new BrowserMultiFormatReader();
          const controls = await reader.decodeFromStream(stream, el, (result) => { if (result) found(result.getText()); });
          stopZxing = () => controls.stop();
        }
      } catch (e) {
        const name = (e as { name?: string }).name;
        setError(name === 'NotAllowedError'
          ? 'Camera access was blocked. Allow the camera for this site in the browser settings, or type the tracking number instead.'
          : 'The camera could not be started. Type the tracking number instead.');
      }
    };
    void start();

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stopZxing?.();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ width: 'min(480px, 96vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>Scan the shipping label</ThemedDialogTitle>
          <DialogContent>
            {error
              ? <MessageBar intent="error"><MessageBarBody>{error}</MessageBarBody></MessageBar>
              : <video ref={video} muted playsInline aria-label="Camera view" style={{ width: '100%', borderRadius: 8, background: '#000', aspectRatio: '4 / 3', objectFit: 'cover' }} />}
            <p style={{ margin: '8px 0 0' }}>Hold the barcode on the box inside the picture.</p>
          </DialogContent>
          <DialogActions><Button onClick={onClose}>Cancel</Button></DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
