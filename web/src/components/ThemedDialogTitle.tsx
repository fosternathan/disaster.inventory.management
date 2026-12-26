import { DialogTitle, makeStyles, tokens } from '@fluentui/react-components';
import type { ComponentProps } from 'react';
import { useTerms } from '../app/brandingStore';

const useStyles = makeStyles({
  // Brand foreground follows the active theme (blue in Test, teal in Production).
  title: { color: tokens.colorBrandForeground1 },
});

/** DialogTitle colored with the theme's brand color; use for every dialog title. */
export function ThemedDialogTitle({ className, children, ...props }: ComponentProps<typeof DialogTitle>) {
  const styles = useStyles();
  const say = useTerms();
  return (
    <DialogTitle {...props} className={[styles.title, className].filter(Boolean).join(' ')}>
      {typeof children === 'string' ? say(children) : children}
    </DialogTitle>
  );
}
