import { MessageBar, MessageBarBody } from '@fluentui/react-components';
import { useCurrentDr } from '../disaster-responses/CurrentDrContext';
import type { DisasterResponse } from '../../api/types';

/** Every equipment screen works inside one Disaster Response; this tells the user when there is none to work in. */
export function useRequiredDr(): { dr: DisasterResponse | null; notice: React.ReactNode } {
  const current = useCurrentDr();
  const dr = current?.current ?? null;
  const notice = dr ? null : (
    <MessageBar intent="warning">
      <MessageBarBody>No Disaster Response is selected. Choose one in the header, or ask an administrator to assign you to one.</MessageBarBody>
    </MessageBar>
  );
  return { dr, notice };
}
