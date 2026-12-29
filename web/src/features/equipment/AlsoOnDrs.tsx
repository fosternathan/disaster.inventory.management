import { Field, Option } from '@fluentui/react-components';
import { Dropdown } from '../../components/Dropdown';
import { useAuth } from '../../auth/AuthContext';
import { useDisasterResponses } from '../disaster-responses/disasterResponses.api';

/** The other Disaster Responses that may use a location or vendor. People limited to their DRs do not choose this. */
export function AlsoOnDrs({ ownerDrId, value, onChange }: { ownerDrId: number | null; value: number[]; onChange: (ids: number[]) => void }) {
  const { user } = useAuth();
  const { data } = useDisasterResponses();
  if (user?.drOnly) return null;
  const others = (data ?? []).filter((d) => d.id !== ownerDrId);
  return (
    <Field label="Also on these DRs" hint="Their people can see and use it too.">
      <Dropdown
        multiselect
        value={others.filter((d) => value.includes(d.id)).map((d) => d.drNumber).join(', ')}
        selectedOptions={value.map(String)}
        onOptionSelect={(_, d) => onChange(d.selectedOptions.map(Number))}
      >
        {others.map((d) => <Option key={d.id} value={String(d.id)} text={`${d.drNumber} ${d.name}`}>{d.drNumber} {d.name}</Option>)}
      </Dropdown>
    </Field>
  );
}
