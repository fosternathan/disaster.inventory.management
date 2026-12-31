import { useState } from 'react';
import { Button, Checkbox, Field, Input, MessageBar, MessageBarBody, Option, Spinner } from '@fluentui/react-components';
import { AddRegular } from '@fluentui/react-icons';
import { getErrorMessage } from '../../api/errors';
import type { CaseContent, CaseDetail } from '../../api/types';
import { Dropdown } from '../../components/Dropdown';
import { useCandidates } from './cases.api';
import { splitContents } from './splitContents';

/** More than this is too long to look through, so the rest is found by searching. */
const SHOWN = 100;

const remarks = (c: CaseContent) =>
  [c.status === 'Missing' ? 'recorded as missing' : c.loose === false && 'in another case', c.sizeFits === false && 'looks too big'].filter(Boolean).join(', ');

/**
 * Everything that could go in the case, narrowed to one item type or by what is typed. Tick some and press the button, or drag them onto the case: dragging a ticked one brings
 * all the ticked ones, dragging another brings only that. A touch screen has no dragging, so the button always does the same.
 */
export function AddToCase({ drId, box, busy, onDrag, onAdd }: {
  drId: number; box: CaseDetail; busy: boolean; onDrag: (dragged: CaseContent[] | null) => void; onAdd: (items: CaseContent[], added: () => void) => void;
}) {
  const candidates = useCandidates(drId, box.id);
  const [ticked, setTicked] = useState<number[]>([]);
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const all = (candidates.data ?? []).filter((c) => !box.items.some((i) => i.id === c.id));
  const chosen = all.filter((c) => ticked.includes(c.id));
  // Every item type there is something of, with how many. A type stays chosen after the last of it goes in.
  const counts = new Map<string, number>(type ? [[type, 0]] : []);
  for (const c of all) if (c.typeName) counts.set(c.typeName, (counts.get(c.typeName) ?? 0) + 1);
  const types = [...counts].sort(([a], [b]) => a.localeCompare(b));
  const typeText = (name: string) => `${name} (${counts.get(name) ?? 0})`;
  const term = search.trim().toLowerCase();
  const found = all.filter((c) => (!type || c.typeName === type) && (!term || `${c.itemNumber} ${c.description} ${c.serialNumber} ${c.assetNumber}`.toLowerCase().includes(term)));
  const unticked = found.filter((c) => !ticked.includes(c.id));
  const shown = splitContents(found.slice(0, SHOWN)).filter((g) => g.list.length > 0);
  return (
    <section aria-label="Add to this case" style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
      <strong>Add to this case</strong>
      <span>Choose an item type, tick what goes in and press Add, or drag it onto the case.</span>
      <Field label="Item type">
        <Dropdown style={{ minWidth: 0 }} value={type ? typeText(type) : 'All types'} selectedOptions={[type]} onOptionSelect={(_, d) => setType(d.optionValue ?? '')}>
          <Option value="">All types</Option>
          {types.map(([name]) => <Option key={name} value={name} text={typeText(name)}>{typeText(name)}</Option>)}
        </Dropdown>
      </Field>
      <Field label="Find an item or case"><Input value={search} onChange={(_, d) => setSearch(d.value)} /></Field>
      {candidates.isLoading && <Spinner size="tiny" label="Loading..." />}
      {candidates.isError && <MessageBar intent="error" layout="multiline"><MessageBarBody>{getErrorMessage(candidates.error)}</MessageBarBody></MessageBar>}
      {candidates.data && found.length === 0 && <span>{term || type ? 'Nothing here matches.' : 'Nothing at this location fits this case.'}</span>}
      <div style={{ maxHeight: '40vh', overflowY: 'auto' }}>
        {shown.map((g) => (
          <div key={g.name}>
            <strong>{g.name}</strong>
            <ul aria-label={`${g.name} to add`} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {g.list.map((c) => (
                <li
                  key={c.id} draggable={!busy} style={{ cursor: busy ? undefined : 'grab', borderTop: '1px solid var(--colorNeutralStroke2)' }}
                  onDragStart={(e) => {
                    // Firefox starts no drag without some data.
                    e.dataTransfer.setData('text/plain', c.itemNumber);
                    e.dataTransfer.effectAllowed = 'move';
                    onDrag(ticked.includes(c.id) ? chosen : [c]);
                  }}
                  onDragEnd={() => onDrag(null)}
                >
                  <Checkbox label={`${c.itemNumber} – ${c.description}${remarks(c) && ` (${remarks(c)})`}`} checked={ticked.includes(c.id)}
                    onChange={(_, d) => setTicked((t) => (d.checked ? [...t, c.id] : t.filter((id) => id !== c.id)))} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {found.length > SHOWN && <span>{`Showing ${SHOWN} of ${found.length}. Type part of a number or description to find the rest.`}</span>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {type && unticked.length > 0 && <Button disabled={busy} onClick={() => setTicked((t) => [...t, ...unticked.map((c) => c.id)])}>{`Tick all ${found.length}`}</Button>}
        <Button icon={<AddRegular />} disabled={chosen.length === 0 || busy} onClick={() => onAdd(chosen, () => setTicked([]))}>
          {chosen.length > 0 ? `Add ${chosen.length} to case` : 'Add to case'}
        </Button>
      </div>
    </section>
  );
}
