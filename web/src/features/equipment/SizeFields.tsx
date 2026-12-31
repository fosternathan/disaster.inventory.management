import { Field, Input } from '@fluentui/react-components';

/** Length, width and height in inches, as typed. `caseSize.ts` reads and checks them. */
export function SizeFields({ value, onChange }: { value: string[]; onChange: (value: string[]) => void }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
      {['Length', 'Width', 'Height'].map((name, i) => (
        <Field key={name} label={`${name} (inches)`}>
          <Input type="number" min={0} step="0.25" style={{ minWidth: 0 }} input={{ style: { minWidth: 0, width: '100%' } }} value={value[i]}
            onChange={(_, d) => onChange(value.map((v, at) => (at === i ? d.value : v)))} />
        </Field>
      ))}
    </div>
  );
}
