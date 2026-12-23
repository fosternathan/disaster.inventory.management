/**
 * The avatar letters: the first and last initial of the display name, or only the first if the name has one word. With no
 * display name, the first letter of the email address.
 */
export function avatarInitials(displayName?: string | null, email?: string | null): string {
  const words = (displayName ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length > 0) {
    const first = words[0][0];
    const last = words.length > 1 ? words[words.length - 1][0] : '';
    return (first + last).toUpperCase();
  }
  const local = (email ?? '').trim();
  return local ? local[0].toUpperCase() : '?';
}
