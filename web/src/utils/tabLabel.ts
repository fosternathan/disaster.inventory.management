/** A related-record tab's label with how many records it holds, e.g. "Contracts (3)". No count until the data has loaded. */
export function tabLabel(label: string, count: number | undefined): string {
  return count === undefined ? label : `${label} (${count})`;
}
