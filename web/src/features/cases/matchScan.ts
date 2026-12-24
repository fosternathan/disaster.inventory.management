interface Numbered { itemNumber: string; serialNumber: string; assetNumber: string }

/** The thing a scanned barcode names: its item number first, then its serial or asset number. */
export function matchScan<T extends Numbered>(list: T[], scanned: string): T | undefined {
  const wanted = scanned.trim().toLowerCase();
  return list.find((i) => i.itemNumber.toLowerCase() === wanted)
    ?? list.find((i) => i.serialNumber.toLowerCase() === wanted || i.assetNumber.toLowerCase() === wanted);
}
