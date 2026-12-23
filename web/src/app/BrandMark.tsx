import { useState } from 'react';
import { BuildingColor } from '@fluentui/react-icons';
import { useBranding } from '../features/settings/branding.api';

interface BrandMarkProps {
  size?: number;
}

/**
 * The logo at the left of the header. It is the logo an admin chose in Settings (Header logo), or the built-in generic
 * mark (public/logo.svg) until one is chosen. Falls back to a neutral icon if the image cannot be loaded.
 */
export function BrandMark({ size = 24 }: BrandMarkProps) {
  const [failed, setFailed] = useState(false);
  const custom = useBranding().data?.logoDataUrl;

  if (failed) {
    return <BuildingColor fontSize={size} />;
  }

  return (
    <img
      src={custom ?? '/logo.svg'}
      alt="Logo"
      height={size}
      style={{ display: 'block' }}
      onError={() => setFailed(true)}
    />
  );
}
