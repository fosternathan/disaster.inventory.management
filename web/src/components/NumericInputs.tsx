import { useState } from 'react';
import { Input } from '@fluentui/react-components';

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** Whole-number input, narrow by default. Empty or invalid input becomes 0. */
export function CountInput({ value, onChange, width = 72, disabled, ariaLabel }: { value: number; onChange: (v: number) => void; width?: number; disabled?: boolean; ariaLabel?: string }) {
  return (
    <Input
      inputMode="numeric"
      disabled={disabled}
      aria-label={ariaLabel}
      style={{ width: '100%', maxWidth: width, minWidth: 0 }}
      input={{ style: { width: '100%', minWidth: 0 } }}
      value={String(value)}
      onFocus={(e) => e.target.select()}
      onChange={(_, d) => onChange(Math.max(0, parseInt(d.value.replace(/\D/g, ''), 10) || 0))}
    />
  );
}

/** Money input: shows $1,234.50 when not focused and the raw number while typing. Empty becomes 0. */
export function CurrencyInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <Input
      inputMode="decimal"
      style={{ width: '100%', maxWidth: 140, minWidth: 0 }}
      input={{ style: { width: '100%', minWidth: 0 } }}
      value={text ?? currency.format(value)}
      onFocus={(e) => {
        setText(value === 0 ? '' : String(value));
        e.target.select();
      }}
      onChange={(_, d) => {
        const cleaned = d.value.replace(/[^0-9.]/g, '');
        setText(cleaned);
        onChange(Number(cleaned) || 0);
      }}
      onBlur={() => setText(null)}
    />
  );
}

/** Money input that can be left empty (null = "not set"); `placeholder` shows what applies when it is empty. */
export function OptionalCurrencyInput({ value, onChange, placeholder, disabled, ariaLabel }: {
  value: number | null | undefined; onChange: (v: number | null) => void; placeholder?: string; disabled?: boolean; ariaLabel?: string;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <Input
      inputMode="decimal"
      disabled={disabled}
      aria-label={ariaLabel}
      placeholder={placeholder}
      style={{ width: '100%', maxWidth: 140, minWidth: 0 }}
      input={{ style: { width: '100%', minWidth: 0 } }}
      value={text ?? (value == null ? '' : currency.format(value))}
      onFocus={(e) => {
        setText(value == null ? '' : String(value));
        e.target.select();
      }}
      onChange={(_, d) => {
        const cleaned = d.value.replace(/[^0-9.]/g, '');
        setText(cleaned);
        onChange(cleaned === '' ? null : Number(cleaned) || 0);
      }}
      onBlur={() => setText(null)}
    />
  );
}
