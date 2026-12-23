import { Badge, makeStyles, mergeClasses, shorthands, tokens } from '@fluentui/react-components';
import {
  COUNT_OUTCOME_COLORS,
  COUNT_OUTCOME_LABELS,
  DISASTER_RESPONSE_STATUS_COLORS,
  DISASTER_RESPONSE_STATUS_LABELS,
  ITEM_STATUS_COLORS,
  ITEM_STATUS_LABELS,
  SHIPMENT_STATUS_COLORS,
  SHIPMENT_STATUS_LABELS,
} from '../api/labels';
import type { PillColor } from '../api/labels';
import type { CountOutcome, DisasterResponseStatus, ItemStatus, ShipmentStatus } from '../api/types';

/*
 * Statuses, availability and request types are always shown as pills: a light tinted background with a darker accent
 * border in the same color family. `label` lets a screen pass an admin-renamed lookup name; otherwise the built-in
 * label is used.
 */

const useStyles = makeStyles({
  brand: { ...shorthands.borderColor(tokens.colorBrandStroke1) },
  success: { ...shorthands.borderColor(tokens.colorPaletteGreenBorder2) },
  warning: { ...shorthands.borderColor(tokens.colorPaletteMarigoldBorder2) },
  danger: { ...shorthands.borderColor(tokens.colorPaletteRedBorder2) },
  severe: { ...shorthands.borderColor(tokens.colorPaletteDarkOrangeBorder2) },
  informative: { ...shorthands.borderColor(tokens.colorNeutralStroke1) },
  subtle: { ...shorthands.borderColor(tokens.colorNeutralStroke1) },
});

/** The one pill look: tinted (light) background plus a darker border in the pill's color. */
export function Pill({ color, icon, children }: { color: PillColor; icon?: React.ReactElement; children: React.ReactNode }) {
  const styles = useStyles();
  return (
    <Badge appearance="tint" color={color} icon={icon} className={mergeClasses(styles[color])}>
      {children}
    </Badge>
  );
}

export function DisasterResponseStatusPill({ status }: { status: DisasterResponseStatus }) {
  return <Pill color={DISASTER_RESPONSE_STATUS_COLORS[status] ?? 'informative'}>{DISASTER_RESPONSE_STATUS_LABELS[status] ?? status}</Pill>;
}

export function ItemStatusPill({ status }: { status: ItemStatus }) {
  return <Pill color={ITEM_STATUS_COLORS[status] ?? 'informative'}>{ITEM_STATUS_LABELS[status] ?? status}</Pill>;
}

export function CountOutcomePill({ outcome }: { outcome: CountOutcome }) {
  return <Pill color={COUNT_OUTCOME_COLORS[outcome] ?? 'informative'}>{COUNT_OUTCOME_LABELS[outcome] ?? outcome}</Pill>;
}

export function ShipmentStatusPill({ status }: { status: ShipmentStatus }) {
  return <Pill color={SHIPMENT_STATUS_COLORS[status] ?? 'informative'}>{SHIPMENT_STATUS_LABELS[status] ?? status}</Pill>;
}
