import { useState, type InputHTMLAttributes } from 'react';

interface NumberFieldProps
  extends Omit<
    InputHTMLAttributes<HTMLInputElement>,
    'type' | 'value' | 'onChange' | 'min' | 'max'
  > {
  value: number | undefined;
  onValueChange: (next: number) => void;
  min?: number;
  max?: number;
  allowNegative?: boolean;
}

export function NumberField({
  value,
  onValueChange,
  min,
  max,
  allowNegative = false,
  onFocus,
  onBlur,
  onKeyDown,
  ...rest
}: NumberFieldProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState<string>('');

  const displayedValue = isFocused ? draft : value === undefined ? '' : String(value);

  const commitDraft = (raw: string) => {
    const normalized = raw.trim().replace(',', '.');
    if (normalized === '' || normalized === '-' || normalized === '.') {
      return;
    }
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) {
      return;
    }
    let clamped = parsed;
    if (min !== undefined && clamped < min) {
      clamped = min;
    }
    if (max !== undefined && clamped > max) {
      clamped = max;
    }
    onValueChange(clamped);
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      value={displayedValue}
      onFocus={(e) => {
        setIsFocused(true);
        setDraft(value === undefined ? '' : String(value));
        onFocus?.(e);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        const pattern = allowNegative ? /^-?\d*[.,]?\d*$/ : /^\d*[.,]?\d*$/;
        if (!pattern.test(raw)) {
          return;
        }
        setDraft(raw);

        const normalized = raw.trim().replace(',', '.');
        if (
          normalized === '' ||
          normalized === '-' ||
          normalized === '.' ||
          normalized.endsWith('.')
        ) {
          return;
        }
        const parsed = Number(normalized);
        if (!Number.isFinite(parsed)) {
          return;
        }
        if ((min === undefined || parsed >= min) && (max === undefined || parsed <= max)) {
          onValueChange(parsed);
        }
      }}
      onBlur={(e) => {
        commitDraft(draft);
        setIsFocused(false);
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commitDraft(draft);
          e.currentTarget.blur();
        }
        onKeyDown?.(e);
      }}
    />
  );
}
