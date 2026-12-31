import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FluentProvider, webDarkTheme, webLightTheme, type Theme } from '@fluentui/react-components';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaseOptions } from '../cases/caseOptions.api';

const mocks = vi.hoisted(() => ({ save: vi.fn(), saved: undefined as unknown }));
vi.mock('../cases/caseOptions.api', async (original) => {
  const real = await original<typeof import('../cases/caseOptions.api')>();
  return {
    ...real,
    useCaseOptions: () => real.DEFAULT_CASE_OPTIONS,
    useSavedCaseOptions: () => ({ data: mocks.saved, isLoading: false, isError: false }),
    useSaveCaseOptions: () => ({ mutate: mocks.save, reset: vi.fn(), isPending: false, isError: false, isSuccess: false }),
  };
});

import { CASE_COLORS, DEFAULT_CASE_OPTIONS } from '../cases/caseOptions.api';
import { getThemeFor } from '../../app/theme';
import { CaseOptionsCard } from './CaseOptionsCard';

const show = (saved: Partial<CaseOptions> = {}) => {
  mocks.saved = { ...DEFAULT_CASE_OPTIONS, ...saved };
  return render(<FluentProvider theme={webLightTheme}><CaseOptionsCard /></FluentProvider>);
};
const pick = async (user: ReturnType<typeof userEvent.setup>, field: string, option: string) => {
  await user.click(screen.getByRole('combobox', { name: field }));
  await user.click(await screen.findByRole('option', { name: option }));
};
const sample = (name: string) => within(screen.getByRole('list', { name: 'How it will look' })).getByText(name).closest('li')!;

// Scenarios 276 to 278 in docs/test-scenarios.md.
describe('CaseOptionsCard', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it('shows how the chosen colors and font will look, and saves them', async () => {
    const user = userEvent.setup();
    show();
    const before = getComputedStyle(sample('Laptop case')).backgroundColor;
    await pick(user, 'Sealed cases', 'Teal');
    await pick(user, 'Weight', 'Bold');
    await user.click(screen.getByRole('switch', { name: 'Italic' }));
    expect(getComputedStyle(sample('Laptop case')).backgroundColor).not.toBe(before);
    expect(getComputedStyle(sample('Laptop case')).fontStyle).toBe('italic');
    expect(getComputedStyle(sample('Laptop')).fontStyle).not.toBe('italic');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(mocks.save).toHaveBeenCalledWith({ ...DEFAULT_CASE_OPTIONS, sealedColor: 'Teal', caseWeight: 'Bold', caseItalic: true });
  });

  it('turns seals off, and goes back to the built-in look without turning them on', async () => {
    const user = userEvent.setup();
    show({ openColor: 'Red', caseWeight: 'Bold' });
    await user.click(screen.getByRole('switch', { name: 'Use seals on cases' }));
    expect(screen.queryByRole('combobox', { name: 'Sealed cases' })).not.toBeInTheDocument();
    expect(sample('Laptop case')).not.toHaveTextContent('ealed');
    await user.click(screen.getByRole('button', { name: 'Use the built-in colors and font' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(mocks.save).toHaveBeenCalledWith({ ...DEFAULT_CASE_OPTIONS, useSeals: false });
  });
});

/** WCAG contrast of two #rrggbb colors. */
function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    const [r, g, blue] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * blue;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}
const full = (hex: string) => (hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join('')}` : hex);

// Scenario 278.
describe('row colors', () => {
  const themes: [string, Theme][] = [['light', getThemeFor('Test', 'light')], ['dark', getThemeFor('Test', 'dark')], ['production dark', getThemeFor('Production', 'dark')], ['Fluent dark', webDarkTheme]];
  it.each(themes)('can all be read on in the %s theme', (_, theme) => {
    for (const name of CASE_COLORS.filter((c) => c !== 'None')) {
      const token = `colorPalette${name === 'Orange' ? 'Pumpkin' : name}Background2` as keyof Theme;
      expect(contrast(full(String(theme[token])), full(theme.colorNeutralForeground1)), name).toBeGreaterThanOrEqual(4.5);
    }
  });
});
