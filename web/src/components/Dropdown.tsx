import { Children, isValidElement, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { Combobox, Option } from '@fluentui/react-components';
import type { ComboboxProps } from '@fluentui/react-components';

/**
 * The app's drop-down: a Fluent Combobox that filters its options as the user types. It takes the same props as
 * Fluent's Dropdown (value, selectedOptions, onOptionSelect, multiselect, ...), so screens import this instead.
 * Non-Option children (e.g. Select all / Clear all buttons) are always shown.
 */
export type DropdownProps = ComboboxProps;

function optionText(option: ReactElement<{ text?: string; children?: ReactNode }>): string {
  if (typeof option.props.text === 'string') return option.props.text;
  const parts: string[] = [];
  const walk = (node: ReactNode) => {
    Children.forEach(node, (child) => {
      if (typeof child === 'string' || typeof child === 'number') parts.push(String(child));
      else if (isValidElement<{ children?: ReactNode }>(child)) walk(child.props.children);
    });
  };
  walk(option.props.children);
  return parts.join('');
}

export function Dropdown({ children, value, onChange, onOpenChange, onOptionSelect, input, selectedOptions, multiselect, ...rest }: DropdownProps) {
  // null = the user has not typed; show the selected value. Otherwise show what they typed and filter by it.
  const [query, setQuery] = useState<string | null>(null);
  const needle = query?.trim().toLowerCase() ?? '';

  const shown = needle
    ? Children.toArray(children).filter((child) => {
        if (!isValidElement(child) || child.type !== Option) return true;
        return optionText(child as ReactElement<{ text?: string; children?: ReactNode }>).toLowerCase().includes(needle);
      })
    : children;
  const hasOptions = Children.toArray(shown).some((child) => isValidElement(child) && child.type === Option);

  // What Enter or Tab picks while something is typed: an option starting with it, else the first one containing it.
  type OptionElement = ReactElement<{ text?: string; value?: string; disabled?: boolean; children?: ReactNode }>;
  const matches = needle
    ? Children.toArray(shown).filter((child): child is OptionElement => isValidElement(child) && child.type === Option && !(child as OptionElement).props.disabled)
    : [];
  const best = matches.find((o) => optionText(o).toLowerCase().startsWith(needle)) ?? matches[0];

  const inputSlot = typeof input === 'object' && input !== null ? input : {};

  return (
    <Combobox
      {...rest}
      multiselect={multiselect}
      selectedOptions={selectedOptions}
      value={query ?? value}
      input={{
        ...inputSlot,
        onKeyDownCapture: (e) => {
          if (!best || (e.key !== 'Enter' && e.key !== 'Tab')) return;
          const optionValue = best.props.value ?? optionText(best);
          const chosen = selectedOptions ?? [];
          // A list that takes several only ever adds this way, so a second press cannot undo the first.
          const next = multiselect ? (chosen.includes(optionValue) ? chosen : [...chosen, optionValue]) : [optionValue];
          // Ours is the pick: Fluent must not also take whichever option it had highlighted. Tab still moves on.
          e.stopPropagation();
          if (e.key === 'Enter') e.preventDefault();
          setQuery(null);
          onOptionSelect?.(e, { optionValue, optionText: optionText(best), selectedOptions: next });
        },
        onFocus: (e) => {
          // Select the current text so typing replaces it.
          e.currentTarget.select();
          inputSlot.onFocus?.(e);
        },
      }}
      onChange={(e) => {
        setQuery(e.target.value);
        onChange?.(e);
      }}
      onOpenChange={(e, data) => {
        if (!data.open) setQuery(null);
        onOpenChange?.(e, data);
      }}
      onOptionSelect={(e, data) => {
        setQuery(null);
        onOptionSelect?.(e, data);
      }}
    >
      {shown}
      {needle && !hasOptions ? <Option value="" text="" disabled>No matches</Option> : null}
    </Combobox>
  );
}
