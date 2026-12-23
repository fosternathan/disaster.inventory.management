import { useState } from 'react';
import {
  Body1,
  Body1Strong,
  Button,
  Card,
  CardHeader,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  MessageBar,
  MessageBarBody,
  SpinButton,
  tokens,
} from '@fluentui/react-components';
import { getErrorMessage } from '../../api/errors';
import type { TestDataAction } from '../../api/types';
import { useResetTestData, useTestDataActions } from './testData.api';

const MAX_COUNT = 50;

/**
 * Admin-only data resets for local (Development) and Test environments. Renders nothing when the API says the feature is
 * unavailable (any other environment answers 404), so it never shows up outside Test.
 */
export function TestDataCard() {
  const { data: actions } = useTestDataActions();
  const reset = useResetTestData();
  const [pending, setPending] = useState<TestDataAction | null>(null);
  const [count, setCount] = useState(5);
  const [message, setMessage] = useState<string | null>(null);

  if (!actions) return null;

  const countValid = Number.isInteger(count) && count >= 1 && count <= MAX_COUNT;

  const open = (action: TestDataAction) => {
    reset.reset();
    setMessage(null);
    setPending(action);
  };

  const confirm = () => {
    if (!pending) return;
    reset.mutate(
      { key: pending.key, count: pending.requiresCount ? count : undefined },
      {
        onSuccess: (result) => {
          setMessage(result.message);
          setPending(null);
        },
      },
    );
  };

  return (
    <Card>
      <CardHeader header={<Body1Strong>Test and Training Data</Body1Strong>} />
      <div style={{ padding: '0 16px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <MessageBar intent="warning">
          <MessageBarBody>Only available in local and Test environments. Each action permanently deletes all existing data first.</MessageBarBody>
        </MessageBar>
        {message && (
          <MessageBar intent="success">
            <MessageBarBody>{message}</MessageBarBody>
          </MessageBar>
        )}
        {reset.isError && !pending && (
          <MessageBar intent="error">
            <MessageBarBody>{getErrorMessage(reset.error)}</MessageBarBody>
          </MessageBar>
        )}

        {actions.map((action) => (
          <section
            key={action.key}
            aria-label={action.name}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              padding: 16,
              border: `1px solid ${tokens.colorNeutralStroke2}`,
              borderRadius: tokens.borderRadiusMedium,
            }}
          >
            <Body1Strong>{action.name}</Body1Strong>
            <Body1>{action.description}</Body1>
            <div>
              <Button appearance="primary" onClick={() => open(action)}>
                {action.name}…
              </Button>
            </div>
          </section>
        ))}
      </div>

      <Dialog open={pending !== null} onOpenChange={(_, d) => !d.open && !reset.isPending && setPending(null)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>{pending?.name}</DialogTitle>
            <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Body1>{pending?.description}</Body1>
              {pending?.requiresCount && (
                <Field
                  label="Number of Disaster Responses"
                  validationMessage={countValid ? undefined : `Enter a whole number from 1 to ${MAX_COUNT}.`}
                >
                  <SpinButton
                    min={1}
                    max={MAX_COUNT}
                    value={count}
                    onChange={(_, d) => setCount(d.value ?? Number(d.displayValue))}
                  />
                </Field>
              )}
              {reset.isError && (
                <MessageBar intent="error">
                  <MessageBarBody>{getErrorMessage(reset.error)}</MessageBarBody>
                </MessageBar>
              )}
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" disabled={reset.isPending} onClick={() => setPending(null)}>
                Cancel
              </Button>
              <Button
                appearance="primary"
                disabled={reset.isPending || (pending?.requiresCount === true && !countValid)}
                onClick={confirm}
              >
                {reset.isPending ? 'Resetting…' : 'Delete all data and reset'}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </Card>
  );
}
