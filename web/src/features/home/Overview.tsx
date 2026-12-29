import { useState } from 'react';
import { Badge, Button, Card, Field, MessageBar, MessageBarBody, Option, Spinner, Subtitle1, Subtitle2, Text } from '@fluentui/react-components';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { DisasterResponseStatusPill } from '../../components/Pills';
import type { DisasterResponseStatus } from '../../api/types';
import { useCurrentDr } from '../disaster-responses/CurrentDrContext';
import { useAuth } from '../../auth/AuthContext';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';
import { Dropdown } from '../../components/Dropdown';
import { LastRefreshed } from '../../components/LastRefreshed';
import { useRememberedFilter } from '../../components/useRememberedFilter';
import { StockTiles } from '../stock-tiles/StockTiles';
import type { StockTile } from '../stock-tiles/stockTiles.api';
import { DashboardTypesDialog } from './DashboardTypesDialog';

interface DrSummary { id: number; drNumber: string; name: string; status: DisasterResponseStatus; items: number; inStock: number; issued: number; onTheWay: number; missing: number; staffOnSite: number; types?: TypeStock[]; tiles?: StockTile[] }
interface TypeStock { itemTypeId: number; name: string; color: string; inStock: number; restockBelow: number | null; restock: boolean }
interface WarehouseSummary { id: number; name: string; city: string; state: string; inStock: number; cases: number; outbound: number; tiles?: StockTile[] }
export interface OverviewData { disasterResponses: DrSummary[]; warehouses: WarehouseSummary[] }

const cards = { display: 'flex', flexDirection: 'column', gap: 12 } as const;

/** As many columns as fit, so a wide card is not mostly empty. */
function Figures({ of }: { of: [string, number][] }) {
  return (
    <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '2px 32px', margin: 0 }}>
      {of.map(([label, value]) => (
        <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <dt>{label}</dt><dd style={{ margin: 0 }}><strong>{value}</strong></dd>
        </div>
      ))}
    </dl>
  );
}

/** The dashboard: every open Disaster Response the user may see with its figures, and the warehouses for the center's staff. */
export function Overview() {
  const overview = useQuery({ queryKey: ['overview'], queryFn: async () => (await apiClient.get<OverviewData>('/overview')).data, refetchInterval: GRID_REFRESH_INTERVAL_MS });
  const currentDr = useCurrentDr();
  const navigate = useNavigate();
  const auth = useAuth();
  const isAdmin = auth?.isAdmin;
  const isDrOnly = !!auth?.user?.drOnly;
  const [choosing, setChoosing] = useState(false);
  // The Disaster Response to show; 0 is all of them.
  const [only, setOnly] = useRememberedFilter<number>('home', 'dr', 0, (v): v is number => typeof v === 'number');
  if (overview.isLoading) return <Spinner label="Loading the dashboard..." />;
  if (!overview.data) return <MessageBar intent="error"><MessageBarBody>Couldn't load the dashboard. Is the API running?</MessageBarBody></MessageBar>;
  const { warehouses = [] } = overview.data;
  // The dashboard of a DR-only role is the DR named in the header, with nothing to pick.
  const disasterResponses = (overview.data.disasterResponses ?? []).filter((d) => !isDrOnly || d.id === currentDr?.current?.id);
  // A remembered Disaster Response the user no longer sees shows them all again.
  const chosen = disasterResponses.find((d) => d.id === only);
  const shown = chosen ? [chosen] : disasterResponses;
  const nameOf = (d: DrSummary) => `${d.drNumber} ${d.name}`;
  const open = (id: number) => { currentDr?.select(id); navigate('/inventory'); };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {isAdmin && <div><Button size="small" onClick={() => setChoosing(true)}>Item colours and restock levels</Button></div>}
      {choosing && <DashboardTypesDialog onClose={() => setChoosing(false)} />}
      {disasterResponses.length > 0 ? <Subtitle1 as="h2">{isDrOnly ? 'Disaster Response' : 'Disaster Responses'}</Subtitle1> : <Text>{isDrOnly && currentDr?.current ? 'Your Disaster Response is closed.' : 'No Disaster Response is open.'}</Text>}
      <div style={{ display: 'flex', gap: 16, alignItems: 'end', flexWrap: 'wrap' }}>
        {disasterResponses.length > 1 && (
          <Field label="Show" style={{ width: 'min(320px, 100%)' }}>
            <Dropdown value={chosen ? nameOf(chosen) : 'All Disaster Responses'} selectedOptions={[String(chosen?.id ?? 0)]} onOptionSelect={(_, o) => o.optionValue && setOnly(Number(o.optionValue))}>
              <Option value="0" text="All Disaster Responses">All Disaster Responses</Option>
              {disasterResponses.map((d) => <Option key={d.id} value={String(d.id)} text={nameOf(d)}>{nameOf(d)}</Option>)}
            </Dropdown>
          </Field>
        )}
        <LastRefreshed updatedAt={overview.dataUpdatedAt} isRefreshing={overview.isFetching} />
      </div>
      <div style={cards}>
        {shown.map((d) => (
          <Card key={d.id} role="group" aria-label={`DR ${d.drNumber}`}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <Subtitle2>{d.drNumber} {d.name}</Subtitle2>
              <DisasterResponseStatusPill status={d.status} />
            </div>
            <StockTiles tiles={d.tiles ?? []} label={`Equipment tiles of DR ${d.drNumber}`} />
            <Figures of={[['Equipment', d.items], ['In stock', d.inStock], ['Issued', d.issued], ['Shipments on the way', d.onTheWay], ['Missing', d.missing], ['Staff on site', d.staffOnSite]]} />
            {!!d.types?.length && (
              <ul aria-label={`Watched equipment of DR ${d.drNumber}`} style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {d.types.map((t) => (
                  <li key={t.itemTypeId} style={{ display: 'flex', alignItems: 'center', gap: 8, borderLeft: `6px solid ${t.color || 'transparent'}`, paddingLeft: 8 }}>
                    <span style={{ flex: 1, minWidth: 0 }}>{t.name}</span>
                    {t.restock && <Badge appearance="tint" color="danger">{`Restock: below ${t.restockBelow}`}</Badge>}
                    <strong>{t.inStock}</strong>
                  </li>
                ))}
              </ul>
            )}
            <div><Button size="small" aria-label={`Open the inventory of DR ${d.drNumber}`} onClick={() => open(d.id)}>Open inventory</Button></div>
          </Card>
        ))}
      </div>
      {warehouses.length > 0 && <Subtitle1 as="h2">Warehouses</Subtitle1>}
      <div style={cards}>
        {warehouses.map((w) => (
          <Card key={w.id} role="group" aria-label={w.name}>
            <Subtitle2>{w.name}</Subtitle2>
            <Text>{[w.city, w.state].filter(Boolean).join(', ')}</Text>
            <StockTiles tiles={w.tiles ?? []} label={`Equipment tiles of ${w.name}`} />
            <Figures of={[['Items in stock', w.inStock], ['Cases in stock', w.cases], ['Shipments going out', w.outbound]]} />
          </Card>
        ))}
      </div>
    </div>
  );
}
