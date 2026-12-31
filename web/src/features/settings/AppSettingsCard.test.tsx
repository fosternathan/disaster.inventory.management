import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { FluentProvider, webLightTheme } from '@fluentui/react-components';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./settings.api', () => ({
  useAppSettings: () => ({ data: [{ id: 1, key: 'EmailFrom', displayName: 'Email from', value: 'dims@example.org', isSecret: false }] }),
  useUpdateAppSetting: () => ({ mutate: vi.fn(), reset: vi.fn() }),
}));
vi.mock('./branding.api', () => ({ useBranding: () => ({ data: { logoDataUrl: null, appName: 'County Gear', color: '#0f766e' } }) }));
vi.mock('../cases/caseOptions.api', () => ({ useSavedCaseOptions: () => ({ data: { useSeals: false, caseWeight: 'Bold', caseItalic: true } }) }));
vi.mock('../stock-tiles/stockTiles.api', () => ({
  useItemGroupTiles: () => ({ data: [{ id: 1, showOnDashboard: true, showOnSitrep: true }, { id: 2, showOnDashboard: true, showOnSitrep: false }] }),
}));

import { AppSettingsCard } from './AppSettingsCard';

const show = () => render(
  <FluentProvider theme={webLightTheme}>
    <MemoryRouter initialEntries={['/settings']}>
      <Routes>
        <Route path="settings" element={<AppSettingsCard />} />
        <Route path="settings/tiles" element={<p>Tiles page</p>} />
        <Route path="settings/cases" element={<p>Cases page</p>} />
        <Route path="settings/logo" element={<p>Logo page</p>} />
        <Route path="settings/names" element={<p>Names page</p>} />
      </Routes>
    </MemoryRouter>
  </FluentProvider>,
);

// Scenario 215 in docs/test-scenarios.md.
describe('Settings grid', () => {
  afterEach(cleanup);

  it.each([['Dashboard and SitRep tiles', '2 on the dashboard, 1 on the SitRep', 'Tiles page'], ['Header logo', 'The default logo', 'Logo page'], ['Cases and seals', 'Seals are not used, cases in bold italic type', 'Cases page'], ['Names and color', 'County Gear, #0f766e', 'Names page']])('has a line for %s that opens its page', (name, value, page) => {
    show();
    expect(screen.getByRole('row', { name: new RegExp(name) })).toHaveTextContent(value);
    fireEvent.click(screen.getByRole('button', { name: `Open ${name}` }));
    expect(screen.getByText(page)).toBeInTheDocument();
  });

  it('still edits a value in place, and finds a page by name', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Edit EmailFrom' }));
    expect(screen.getByRole('textbox', { name: 'Value' })).toHaveValue('dims@example.org');
    fireEvent.change(screen.getByRole('textbox', { name: 'Search table' }), { target: { value: 'logo' } });
    expect(screen.queryByText('Email from')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open Header logo' })).toBeInTheDocument();
  });
});
