import { useState } from 'react';
import { Body1Strong, Button, Caption1, Card, CardHeader, Field, MessageBar, MessageBarBody, Option, Spinner, Switch, Text, tokens } from '@fluentui/react-components';
import { getErrorMessage } from '../../api/errors';
import { Dropdown } from '../../components/Dropdown';
import { CASE_COLORS, CASE_WEIGHTS, DEFAULT_CASE_OPTIONS, useSavedCaseOptions, useSaveCaseOptions, type CaseColor, type CaseOptions, type CaseWeight } from '../cases/caseOptions.api';
import { Swatch, useConditionRow } from '../equipment/condition';
import { conditionText } from '../equipment/conditionOf';

const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: tokens.spacingHorizontalM } as const;

const SAMPLES = [
  { name: 'Laptop case', isCase: true, isSealed: true, sealNumber: '4512', maintenanceNote: '' },
  { name: 'Cardboard box', isCase: true, isSealed: false, maintenanceNote: '' },
  { name: 'Case with a broken latch', isCase: true, isSealed: false, maintenanceNote: 'Latch' },
  { name: 'Laptop with a cracked screen', isCase: false, isSealed: false, maintenanceNote: 'Screen' },
  { name: 'Laptop', isCase: false, isSealed: false, maintenanceNote: '' },
];

const nameOf = (color: CaseColor) => (color === 'None' ? 'No color' : color);

function ColorField({ label, value, onChange }: { label: string; value: CaseColor; onChange: (color: CaseColor) => void }) {
  return (
    <Field label={label}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <Swatch color={value} />
        <Dropdown aria-label={label} style={{ minWidth: 0, flex: 1 }} value={nameOf(value)} selectedOptions={[value]} onOptionSelect={(_, d) => d.optionValue && onChange(d.optionValue as CaseColor)}>
          {CASE_COLORS.map((c) => <Option key={c} value={c} text={nameOf(c)}><Swatch color={c} />{nameOf(c)}</Option>)}
        </Dropdown>
      </div>
    </Field>
  );
}

function CaseOptionsForm({ initial }: { initial: CaseOptions }) {
  const [own, setOwn] = useState(initial);
  const save = useSaveCaseOptions();
  const row = useConditionRow(own);
  const set = (change: Partial<CaseOptions>) => {
    save.reset();
    setOwn((o) => ({ ...o, ...change }));
  };
  return (
    <>
      <Switch label="Use seals on cases" checked={own.useSeals} onChange={(_, d) => set({ useSeals: d.checked })} />
      <Caption1>
        {own.useSeals
          ? 'A case can be sealed, with the number of its seal, and every seal it has had is kept.'
          : 'Nothing about seals is shown or asked for. What was recorded is kept, and comes back if seals are used again.'}
      </Caption1>
      <Text weight="semibold">Colors on the Inventory list</Text>
      <div style={grid}>
        {own.useSeals && <ColorField label="Sealed cases" value={own.sealedColor} onChange={(sealedColor) => set({ sealedColor })} />}
        <ColorField label={own.useSeals ? 'Cases that are not sealed' : 'Cases'} value={own.openColor} onChange={(openColor) => set({ openColor })} />
        <ColorField label="Anything that needs maintenance" value={own.maintenanceColor} onChange={(maintenanceColor) => set({ maintenanceColor })} />
      </div>
      <Text weight="semibold">Font of cases on the Inventory list</Text>
      <div style={grid}>
        <Field label="Weight">
          <Dropdown style={{ minWidth: 0 }} value={own.caseWeight} selectedOptions={[own.caseWeight]} onOptionSelect={(_, d) => d.optionValue && set({ caseWeight: d.optionValue as CaseWeight })}>
            {CASE_WEIGHTS.map((w) => <Option key={w} value={w}>{w}</Option>)}
          </Dropdown>
        </Field>
        <Switch label="Italic" checked={own.caseItalic} onChange={(_, d) => set({ caseItalic: d.checked })} style={{ alignSelf: 'end' }} />
      </div>
      <Text weight="semibold">How it will look</Text>
      <ul aria-label="How it will look" style={{ listStyle: 'none', margin: 0, padding: 0, border: `1px solid ${tokens.colorNeutralStroke2}` }}>
        {SAMPLES.map((s) => (
          <li key={s.name} className={row(s)} style={{ padding: '8px 12px', display: 'flex', flexWrap: 'wrap', gap: '4px 16px', borderBottom: `1px solid ${tokens.colorNeutralStroke2}` }}>
            <span style={{ flex: '1 1 200px' }}>{s.name}</span><span style={{ flex: '1 1 160px' }}>{conditionText(s, own.useSeals)}</span>
          </li>
        ))}
      </ul>
      {save.isError && <MessageBar intent="error" layout="multiline"><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
      {save.isSuccess && <MessageBar intent="success"><MessageBarBody>Saved.</MessageBarBody></MessageBar>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Button appearance="primary" disabled={save.isPending} onClick={() => save.mutate(own)}>Save</Button>
        <Button disabled={save.isPending} onClick={() => set({ ...DEFAULT_CASE_OPTIONS, useSeals: own.useSeals })}>Use the built-in colors and font</Button>
      </div>
    </>
  );
}

/** Admin: whether cases have seals, and how cases look on the Inventory list. */
export function CaseOptionsCard() {
  const { data, isLoading, isError, error } = useSavedCaseOptions();
  return (
    <Card style={{ marginBottom: tokens.spacingVerticalL }}>
      <CardHeader header={<Body1Strong>Cases and seals</Body1Strong>} description={<Caption1>For everyone, on every Disaster Response.</Caption1>} />
      {isLoading && <Spinner label="Loading..." />}
      {isError && <MessageBar intent="error" layout="multiline"><MessageBarBody>{getErrorMessage(error)}</MessageBarBody></MessageBar>}
      {data && <CaseOptionsForm initial={data} />}
    </Card>
  );
}
