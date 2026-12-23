/** What the Access loan record (Form 4611C) lists for laptops, cell phones and radios, offered as ticks. Anything else is typed. */
export const COMMON_ACCESSORIES = [
  'Power Supply', 'Mouse', 'Mouse Pad', 'Cable Lock', 'Keyboard', 'Case', 'A/C Charger', 'Car Charger', 'Charging Block', 'USB Cable', 'Charging Base', 'Antenna', 'Battery',
];

/** An item's accessories are kept as one comma-separated text. */
export const splitAccessories = (text: string | undefined) => (text ?? '').split(',').map((a) => a.trim()).filter(Boolean);
