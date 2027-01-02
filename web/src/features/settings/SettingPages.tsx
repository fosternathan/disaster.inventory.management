import { SettingsColor } from '@fluentui/react-icons';
import { PageHeader } from '../../components/PageHeader';
import { StockTilesCard } from '../stock-tiles/StockTilesCard';
import { CustomizeCard } from './CustomizeCard';
import { HeaderLogoCard } from './HeaderLogoCard';

// The settings that need more room than a value: each has its own page, opened from its line in the Settings grid (AppSettingsCard).

export const TileSettingsPage = () => (
  <div>
    <PageHeader title="Equipment categories and tiles" icon={<SettingsColor />} />
    <StockTilesCard />
  </div>
);

export const NamesSettingsPage = () => (
  <div>
    <PageHeader title="Names and color" icon={<SettingsColor />} />
    <CustomizeCard />
  </div>
);

export const LogoSettingsPage = () => (
  <div>
    <PageHeader title="Header logo" icon={<SettingsColor />} />
    <HeaderLogoCard />
  </div>
);
