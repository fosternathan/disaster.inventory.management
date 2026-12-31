import type { ItemType } from '../../api/types';

export type Sized = Pick<ItemType, 'lengthInches' | 'widthInches' | 'heightInches'>;

const sides = (t: Sized) => (t.lengthInches && t.widthInches && t.heightInches ? [t.lengthInches, t.widthInches, t.heightInches].sort((a, b) => a - b) : null);

export const sizeText = (t: Sized) => (sides(t) ? `${t.lengthInches} × ${t.widthInches} × ${t.heightInches} in` : '');

/** The three boxes of a size form: what is typed, as text. */
export const sizeInputs = (t: Sized | undefined) => [t?.lengthInches, t?.widthInches, t?.heightInches].map((v) => (v ? String(v) : ''));

export const toSize = (inputs: string[]) => {
  const [lengthInches, widthInches, heightInches] = inputs.map((v) => (v.trim() ? Number(v) : null));
  return { lengthInches, widthInches, heightInches };
};

/** What is wrong with a typed size, or an empty text. The API checks the same. */
export function sizeProblem(inputs: string[]) {
  const measured = Object.values(toSize(inputs));
  if (measured.some((v) => v === null) && measured.some((v) => v !== null)) return 'Give all three measurements, or none.';
  return measured.some((v) => v !== null && !(v > 0 && v <= 500)) ? 'A measurement is more than 0 and at most 500 inches.' : '';
}

/** Whether one goes inside the other, turned any way that keeps it square to the sides; null when a size is missing. Matches CaseFit.FitsSize in the API. */
export function fitsSize(item: Sized, box: Sized): boolean | null {
  const thing = sides(item);
  const room = sides(box);
  return thing && room ? thing.every((side, i) => side <= room[i]) : null;
}
