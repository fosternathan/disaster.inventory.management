import { Button, Tooltip } from '@fluentui/react-components';
import { OpenRegular } from '@fluentui/react-icons';

interface GoToButtonProps {
  /** What it opens, e.g. "Go to contract 42-1". Shown as the tooltip and used as the accessible name. */
  label: string;
  onClick: () => void;
}

/**
 * The one way to open the details of a row from a grid or card: a small theme-colored (primary) icon button.
 * Use it as the first cell of a row so every related-record list behaves the same.
 */
export function GoToButton({ label, onClick }: GoToButtonProps) {
  return (
    <Tooltip content={label} relationship="label">
      <Button appearance="primary" size="small" icon={<OpenRegular />} onClick={onClick} />
    </Tooltip>
  );
}
