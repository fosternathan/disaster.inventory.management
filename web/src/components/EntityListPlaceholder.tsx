import { Body1, MessageBar, MessageBarBody, MessageBarTitle } from '@fluentui/react-components';
import { PageHeader } from './PageHeader';

interface EntityListPlaceholderProps {
  title: string;
}

/** Temporary placeholder until the entity's grid is wired to the API. */
export function EntityListPlaceholder({ title }: EntityListPlaceholderProps) {
  return (
    <div>
      <PageHeader title={title} />
      <MessageBar intent="info">
        <MessageBarBody>
          <MessageBarTitle>Grid not wired up yet</MessageBarTitle>
          <Body1>This view will list and auto-refresh every 30 seconds once the API and schema are in place.</Body1>
        </MessageBarBody>
      </MessageBar>
    </div>
  );
}
