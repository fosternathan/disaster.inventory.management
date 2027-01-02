import { Button, Caption1, Checkbox, Field, Input, Label, MessageBar, MessageBarBody } from '@fluentui/react-components';
import type { ReactNode } from 'react';
import { getErrorMessage } from '../../api/errors';
import type { AccessoryPick } from './useAccessoryPick';

/** The accessory ticks and the box to type others, for a form laid out with `form-grid`. */
export function AccessoryFields({ pick, label = 'Accessories', hint, children }: { pick: AccessoryPick; label?: string; hint: string; children?: ReactNode }) {
  return (
    <>
      {/* Not a Field: it gives every tick in it one id, so clicking any name would change the first tick. */}
      <div className="full" role="group" aria-label={label}>
        <Label>{label}</Label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
          {pick.choices.map((name) => (
            <Checkbox key={name} label={name} checked={pick.ticked.includes(name)} onChange={(_, d) => pick.tick([name], !!d.checked)} />
          ))}
        </div>
        <Caption1>{hint}</Caption1>
      </div>
      {children}
      <Field label="Other accessories" className="wide" hint="Separate several with commas. Add to the list to offer them on every item."><Input value={pick.other} maxLength={300} onChange={(_, d) => pick.setOther(d.value)} /></Field>
      <div style={{ alignSelf: 'center' }}><Button type="button" disabled={!pick.other.trim() || pick.isAdding} onClick={() => void pick.addToList()}>Add to the list</Button></div>
      {pick.addError && <MessageBar intent="error" layout="multiline" className="full"><MessageBarBody>{getErrorMessage(pick.addError)}</MessageBarBody></MessageBar>}
    </>
  );
}
