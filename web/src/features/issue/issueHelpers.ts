export const dialogSize = { width: 'min(720px, 96vw)', maxWidth: 'min(720px, 96vw)' } as const;

/** True when the scanned or typed text is this item's item, serial or asset number. */
export const matchesNumber = (item: { itemNumber: string; serialNumber: string; assetNumber?: string }, number: string) => {
  const wanted = number.trim().toLowerCase();
  return [item.itemNumber, item.serialNumber, item.assetNumber ?? ''].some((v) => v.toLowerCase() === wanted);
};
