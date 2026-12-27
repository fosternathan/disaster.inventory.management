import { useState } from 'react';
import { Body1Strong, Button, Caption1, Card, CardHeader, Field, Input, MessageBar, MessageBarBody, Text, tokens } from '@fluentui/react-components';
import { AddRegular, DeleteRegular } from '@fluentui/react-icons';
import { getErrorMessage } from '../../api/errors';
import { DEFAULT_NAME, type Customization } from '../../app/brandingStore';
import { useBranding, useSaveCustomization } from './branding.api';

export const MENU_ENTRIES: [string, string][] = [
  ['/', 'Home'], ['/inventory', 'Inventory'], ['/shipping-receiving', 'Shipping and Receiving'], ['/issue-return', 'Issue and Return'],
  ['/vendor-returns', 'Outside Places'], ['/counts', 'Counts'], ['/missing-stock', 'Missing Stock'], ['/locations', 'Locations'], ['/vendors', 'Vendors'],
  ['/staff', 'Staff'], ['/dr-team', 'DR Team'], ['/vehicles', 'Vehicles'], ['/hotels', 'Hotels'], ['/sitreps', 'SitReps'], ['/reports', 'Reports'],
  ['/disaster-responses', 'Disaster Responses'], ['/settings', 'Settings'], ['/users', 'Users and Roles'], ['/lookups', 'Lookups'],
  ['/case-contents', 'Case Contents'], ['/logs', 'Logs'],
];

const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: tokens.spacingHorizontalM } as const;

function CustomizeForm({ initial }: { initial: Customization }) {
  const [own, setOwn] = useState(initial);
  const save = useSaveCustomization();
  const set = (change: Partial<Customization>) => {
    save.reset();
    setOwn((o) => ({ ...o, ...change }));
  };
  const term = (at: number, change: Partial<Customization['terms'][number]>) => set({ terms: own.terms.map((t, i) => (i === at ? { ...t, ...change } : t)) });
  return (
    <>
      <div style={grid}>
        <Field label="Name" hint="Header, sign-in page and packing lists.">
          <Input value={own.appName} placeholder={DEFAULT_NAME} maxLength={60} onChange={(_, d) => set({ appName: d.value })} />
        </Field>
        <Field label="Short name" hint="Shown on a phone.">
          <Input value={own.shortName} placeholder="DIMS" maxLength={12} onChange={(_, d) => set({ shortName: d.value })} />
        </Field>
        <Field label="Colour" hint="Like #0f766e. Empty keeps the built-in colour.">
          <Input
            value={own.color}
            maxLength={7}
            contentAfter={<input type="color" aria-label="Pick a colour" value={/^#[0-9a-f]{6}$/i.test(own.color) ? own.color : '#0f6cbd'} onChange={(e) => set({ color: e.target.value })} />}
            onChange={(_, d) => set({ color: d.value })}
          />
        </Field>
      </div>
      <Text weight="semibold">Menu names</Text>
      <Caption1>A new name is also the page's heading.</Caption1>
      <div style={grid}>
        {MENU_ENTRIES.map(([path, label]) => (
          <Field key={path} label={label}>
            <Input value={own.menu[path] ?? ''} placeholder={label} maxLength={40} onChange={(_, d) => set({ menu: { ...own.menu, [path]: d.value } })} />
          </Field>
        ))}
      </div>
      <Text weight="semibold">Words</Text>
      <Caption1>Replaced in menus, page and window titles and grid headings, including plurals. What people have typed is never changed.</Caption1>
      {own.terms.map((t, i) => (
        <div key={i} style={{ display: 'flex', gap: tokens.spacingHorizontalS, flexWrap: 'wrap', alignItems: 'end' }}>
          <Field label="Instead of"><Input value={t.from} maxLength={40} onChange={(_, d) => term(i, { from: d.value })} /></Field>
          <Field label="Say"><Input value={t.to} maxLength={40} onChange={(_, d) => term(i, { to: d.value })} /></Field>
          <Button appearance="subtle" icon={<DeleteRegular />} aria-label={`Remove word ${i + 1}`} onClick={() => set({ terms: own.terms.filter((_, j) => j !== i) })} />
        </div>
      ))}
      <div><Button icon={<AddRegular />} disabled={own.terms.length >= 20} onClick={() => set({ terms: [...own.terms, { from: '', to: '' }] })}>Add a word</Button></div>
      {save.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
      {save.isSuccess && <MessageBar intent="success"><MessageBarBody>Saved.</MessageBarBody></MessageBar>}
      <div><Button appearance="primary" disabled={save.isPending} onClick={() => save.mutate(own)}>Save names and colour</Button></div>
    </>
  );
}

/** Admin: what this installation calls itself, its menus and its words, and its colour. */
export function CustomizeCard() {
  const { data } = useBranding();
  return (
    <Card style={{ marginBottom: tokens.spacingVerticalL }}>
      <CardHeader header={<Body1Strong>Names and colour</Body1Strong>} description={<Caption1>For an organization that says things differently. Everyone sees these.</Caption1>} />
      {data && <CustomizeForm initial={{ appName: data.appName ?? '', shortName: data.shortName ?? '', color: data.color ?? '', menu: data.menu ?? {}, terms: data.terms ?? [] }} />}
    </Card>
  );
}
