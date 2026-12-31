/** What is in a case, or could go in it, as two groups: single items, and cases packed inside it. */
export const splitContents = <T extends { isCase?: boolean }>(list: T[]) => [
  { name: 'Items', list: list.filter((i) => !i.isCase) },
  { name: 'Cases', list: list.filter((i) => i.isCase) },
];
