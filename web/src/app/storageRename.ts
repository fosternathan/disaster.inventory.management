// The browser storage keys were renamed with the product (tims to dims). This carries a device's saved sign-in, choices and,
// most importantly, unsent offline receipts and issues over to the new names, so nothing is lost on the first load.
const RENAMED = /^tims([.-])/;

export function renameStoredKeys(store: Storage) {
  const old = Array.from({ length: store.length }, (_, i) => store.key(i)!).filter((key) => RENAMED.test(key));
  for (const key of old) {
    const next = key.replace(RENAMED, 'dims$1');
    if (store.getItem(next) === null) store.setItem(next, store.getItem(key)!);
    store.removeItem(key);
  }
}

for (const name of ['localStorage', 'sessionStorage'] as const) {
  try {
    renameStoredKeys(window[name]);
  } catch {
    // Storage blocked or full: the app starts without the old values, which stay where they are.
  }
}
