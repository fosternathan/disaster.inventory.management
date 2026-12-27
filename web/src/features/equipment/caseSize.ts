import type { ItemType } from '../../api/types';

type Sized = Pick<ItemType, 'lengthInches' | 'widthInches' | 'heightInches'>;

const sides = (t: Sized) => (t.lengthInches && t.widthInches && t.heightInches ? [t.lengthInches, t.widthInches, t.heightInches].sort((a, b) => a - b) : null);

export const sizeText = (t: Sized) => (sides(t) ? `${t.lengthInches} × ${t.widthInches} × ${t.heightInches} in` : '');

/** Whether one goes inside the other, turned any way that keeps it square to the sides; null when a size is missing. Matches CaseFit.FitsSize in the API. */
export function fitsSize(item: Sized, box: Sized): boolean | null {
  const thing = sides(item);
  const room = sides(box);
  return thing && room ? thing.every((side, i) => side <= room[i]) : null;
}
