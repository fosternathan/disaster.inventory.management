import { useState } from 'react';
import { Button, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { EditRegular } from '@fluentui/react-icons';
import { getErrorMessage } from '../../api/errors';
import type { CaseDetail } from '../../api/types';
import { sizeInputs, sizeProblem, sizeText, toSize } from '../equipment/caseSize';
import { SizeFields } from '../equipment/SizeFields';
import { useSetCaseSize } from './cases.api';

/** The dimensions of one case. They started as its item type's; changing them here changes only this case. */
export function CaseDimensions({ drId, box, canEdit, onSaved }: { drId: number; box: CaseDetail; canEdit: boolean; onSaved: (saved: CaseDetail) => void }) {
  const [typed, setTyped] = useState<string[] | null>(null);
  const save = useSetCaseSize(drId);
  if (!typed) {
    return (
      <div>
        {`Dimensions: ${sizeText(box) || 'not recorded'}`}
        {canEdit && <Button size="small" appearance="subtle" icon={<EditRegular />} onClick={() => { save.reset(); setTyped(sizeInputs(box)); }}>Change dimensions</Button>}
      </div>
    );
  }
  const problem = sizeProblem(typed);
  return (
    <div role="group" aria-label={`Dimensions of ${box.itemNumber}`} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {save.isError && <MessageBar intent="error" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
      <SizeFields value={typed} onChange={setTyped} />
      <span>{problem || 'The space inside this case. Left blank, it takes the dimensions of its item type.'}</span>
      <div style={{ display: 'flex', gap: 8 }}>
        <Button appearance="primary" disabled={!!problem || save.isPending}
          onClick={() => save.mutate({ caseId: box.id, ...toSize(typed) }, { onSuccess: (saved) => { onSaved(saved); setTyped(null); } })}>Save dimensions</Button>
        <Button onClick={() => setTyped(null)}>Cancel</Button>
      </div>
    </div>
  );
}
