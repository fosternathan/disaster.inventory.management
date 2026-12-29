import { useState } from 'react';
import { Badge, Button, makeStyles, Popover, PopoverSurface, PopoverTrigger, tokens } from '@fluentui/react-components';
import { AlertRegular } from '@fluentui/react-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { useCurrentDr } from '../disaster-responses/CurrentDrContext';

interface Notice { id: number; drNumber: string; disasterResponseId: number; title: string; body: string; link: string; createdAtUtc: string; unread: boolean }

// White on the header's brand fill, like the menu button beside it; a subtle button's own colour is nearly invisible there.
const useStyles = makeStyles({
  bell: {
    minWidth: 0,
    color: tokens.colorNeutralForegroundOnBrand,
    ':hover': { backgroundColor: 'rgba(255,255,255,0.12)', color: tokens.colorNeutralForegroundOnBrand },
    ':hover:active': { backgroundColor: 'rgba(255,255,255,0.2)', color: tokens.colorNeutralForegroundOnBrand },
    ':hover .fui-Button__icon': { color: tokens.colorNeutralForegroundOnBrand },
  },
});

/** The bell in the header: what has happened on the user's Disaster Responses. Opening it marks it read. */
export function NotificationsBell() {
  const styles = useStyles();
  const client = useQueryClient();
  const navigate = useNavigate();
  const currentDr = useCurrentDr();
  const [open, setOpen] = useState(false);
  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await apiClient.get<{ unread: number; items: Notice[] }>('/notifications')).data,
    refetchInterval: 60_000,
  });
  const read = useMutation({
    mutationFn: async (upToId: number) => { await apiClient.post('/notifications/read', { upToId }); },
    onSuccess: () => client.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const items = data?.items ?? [];
  const unread = data?.unread ?? 0;

  return (
    <Popover
      open={open}
      onOpenChange={(_, d) => {
        setOpen(d.open);
        if (!d.open && unread > 0 && items.length > 0) read.mutate(items[0].id);
      }}
    >
      <PopoverTrigger disableButtonEnhancement>
        <Button appearance="subtle" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} icon={<AlertRegular fontSize={22} />} className={styles.bell}>
          {unread > 0 && <Badge size="small" color="danger">{unread > 99 ? '99+' : unread}</Badge>}
        </Button>
      </PopoverTrigger>
      <PopoverSurface style={{ width: 'min(360px, 92vw)', maxHeight: '70vh', overflowY: 'auto' }}>
        <strong>Notifications</strong>
        {items.length === 0 && <div>Nothing yet.</div>}
        <ul aria-label="Notifications" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {items.map((n) => (
            <li key={n.id} style={{ borderTop: '1px solid var(--colorNeutralStroke2)', padding: '8px 0' }}>
              <div style={{ fontWeight: n.unread ? 700 : 400 }}>{n.title}</div>
              <div style={{ overflowWrap: 'anywhere' }}>{n.body}</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--colorNeutralForeground3)' }}>DR {n.drNumber} · {new Date(n.createdAtUtc).toLocaleString()}</span>
                <Button size="small" appearance="subtle" aria-label={`Go to ${n.title}`} onClick={() => { currentDr?.select(n.disasterResponseId); setOpen(false); read.mutate(items[0].id); navigate(n.link); }}>Open</Button>
              </div>
            </li>
          ))}
        </ul>
      </PopoverSurface>
    </Popover>
  );
}
