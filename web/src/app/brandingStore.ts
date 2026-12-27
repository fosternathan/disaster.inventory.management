import { useCallback, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';

export interface Term { from: string; to: string }

/** What this installation calls things. Anything empty keeps the built-in value. */
export interface Customization {
  appName: string;
  shortName: string;
  color: string;
  menu: Record<string, string>;
  terms: Term[];
}

export const DEFAULT_NAME = 'Disaster Inventory Management System';
const KEY = 'dims-customization';
const NONE: Customization = { appName: '', shortName: '', color: '', menu: {}, terms: [] };

// Kept in the browser so the sign-in page, which cannot ask the API, still shows the organization's own name and colour.
function stored(): Customization {
  try {
    return { ...NONE, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Customization>) };
  } catch {
    return NONE;
  }
}

let current = stored();
const listeners = new Set<() => void>();

export function setCustomization(next: Partial<Customization>) {
  current = { ...NONE, ...Object.fromEntries(Object.entries(next).filter(([k, v]) => k in NONE && v != null)) };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage unavailable */
  }
  document.title = current.appName || DEFAULT_NAME;
  listeners.forEach((l) => l());
}

export function useCustomization(): Customization {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}

/** Says this organization's words: whole words and their plurals, keeping a lower-case start where there was one. */
export function replaceTerms(text: string, terms: Term[]): string {
  if (terms.length === 0) return text;
  const ordered = [...terms].sort((a, b) => b.from.length - a.from.length);
  const escaped = ordered.map((t) => t.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return text.replace(new RegExp(`\\b(${escaped.join('|')})(s?)\\b`, 'gi'), (_, word: string, plural: string) => {
    const to = ordered.find((t) => t.from.toLowerCase() === word.toLowerCase())!.to;
    return (word[0] === word[0].toLowerCase() ? to[0].toLowerCase() + to.slice(1) : to) + plural;
  });
}

export function useTerms(): (text: string) => string {
  const { terms } = useCustomization();
  return useCallback((text: string) => replaceTerms(text, terms), [terms]);
}

/** A page's heading: the name given to its menu entry, or its title in this organization's words. */
export function usePageTitle(title: string): string {
  const { menu } = useCustomization();
  const say = useTerms();
  const { pathname } = useLocation();
  return menu[pathname] ?? say(title);
}
