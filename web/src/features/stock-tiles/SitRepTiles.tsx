import { MessageBar, MessageBarBody } from '@fluentui/react-components';
import { LastRefreshed } from '../../components/LastRefreshed';
import { StockTiles } from './StockTiles';
import { useSitRepTiles } from './stockTiles.api';

/** What the Disaster Response has now, above its situation reports. */
export function SitRepTiles({ drId }: { drId: number }) {
  const tiles = useSitRepTiles(drId);
  if (tiles.isError && !tiles.data) return <MessageBar intent="error"><MessageBarBody>Couldn't load the equipment tiles.</MessageBarBody></MessageBar>;
  if (!tiles.data?.length) return null;
  return (
    <div style={{ marginBottom: 16 }}>
      <LastRefreshed updatedAt={tiles.dataUpdatedAt} isRefreshing={tiles.isFetching} />
      <StockTiles tiles={tiles.data} label="Equipment now" />
    </div>
  );
}
