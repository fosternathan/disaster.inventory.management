import { Body1, MessageBar, MessageBarBody, MessageBarTitle } from '@fluentui/react-components';
import { PageHeader } from '../../components/PageHeader';

interface PlannedScreenProps {
  title: string;
  /** The rebuild phase that delivers this screen (see docs/web-app-plan.html). */
  phase: number;
  /** What the legacy the legacy Access app screen did, in a sentence. */
  summary: string;
}

/** Stands in for a screen the rebuild has not reached yet, so the navigation shows the whole app from the first release. */
export function PlannedScreen({ title, phase, summary }: PlannedScreenProps) {
  return (
    <div>
      <PageHeader title={title} />
      <MessageBar intent="info">
        <MessageBarBody>
          <MessageBarTitle>Planned for phase {phase}</MessageBarTitle>
          <Body1>{summary}</Body1>
        </MessageBarBody>
      </MessageBar>
    </div>
  );
}
