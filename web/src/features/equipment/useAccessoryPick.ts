import { useState } from 'react';
import { splitAccessories } from './accessories';
import { useAccessories, useAddAccessory } from './accessories.api';

/** The accessories being chosen for an item or an item type: ticks from the shared list, and others typed. `AccessoryFields` shows them. */
export function useAccessoryPick(initial: string | undefined) {
  const listed = useAccessories();
  const addAccessory = useAddAccessory();
  // The ticks and the typed "other" text are kept apart so a comma being typed is not tidied away under the cursor.
  // What there is already is ticked whether or not it is on the shared list.
  const [ticked, setTicked] = useState(() => splitAccessories(initial));
  const [other, setOther] = useState('');
  const choices = [...listed, ...ticked.filter((a) => !listed.includes(a))];
  const chosen = [...new Set([...choices.filter((a) => ticked.includes(a)), ...splitAccessories(other)])];
  // Saves what is typed to the shared list, so it is a tick on every item from now on.
  const addToList = async () => {
    try {
      const added: string[] = [];
      for (const name of splitAccessories(other)) added.push(await addAccessory.mutateAsync(name));
      setTicked((t) => [...new Set([...t, ...added])]);
      setOther('');
    } catch {
      // The mutation holds the message.
    }
  };
  const tick = (names: string[], on: boolean) => setTicked((t) => (on ? [...new Set([...t, ...names])] : t.filter((a) => !names.includes(a))));
  return { choices, ticked, chosen, tick, other, setOther, addToList, isAdding: addAccessory.isPending, addError: addAccessory.isError ? addAccessory.error : null };
}

export type AccessoryPick = ReturnType<typeof useAccessoryPick>;
