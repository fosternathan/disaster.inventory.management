interface AddressParts {
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  stateCode?: string | null;
  zipCode?: string | null;
}

/** "123 Main St, Suite 4, Dallas, TX 75202" — state and zip are separated by a space (not a comma). */
export function formatAddress(parts: AddressParts | null | undefined): string {
  if (!parts) return '';
  const stateZip = [parts.stateCode, parts.zipCode].map((p) => p?.trim()).filter(Boolean).join(' ');
  return [parts.addressLine1, parts.addressLine2, parts.city, stateZip]
    .map((p) => p?.trim())
    .filter(Boolean)
    .join(', ');
}
