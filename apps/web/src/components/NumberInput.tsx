import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from 'react';

type Props = Omit<ComponentPropsWithoutRef<'input'>, 'type' | 'value' | 'defaultValue' | 'onChange'> & {
  value: number | '';
  onValueChange: (value: number) => void;
  onClear?: () => void;
};

export function NumberInput({ value, onValueChange, onClear, onBlur, onKeyDown, ...props }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const edited = useRef(false);
  const displayValue = value === '' || !Number.isFinite(value) ? '' : String(value);

  useLayoutEffect(() => {
    if (!edited.current && inputRef.current) inputRef.current.value = displayValue;
  }, [displayValue]);

  return <input {...props} ref={inputRef} type="number" defaultValue={displayValue}
    onChange={() => { edited.current = true; }}
    onBlur={event => {
      if (edited.current) {
        edited.current = false;
        const input = event.currentTarget;
        const next = input.valueAsNumber;
        const cleared = input.value === '' && !input.validity.badInput;
        input.value = displayValue;
        if (Number.isFinite(next) && next !== value) onValueChange(next);
        else if (cleared && value !== '') onClear?.();
      }
      onBlur?.(event);
    }}
    onKeyDown={event => {
      onKeyDown?.(event);
      if (event.defaultPrevented) return;
      if (event.key === 'Enter' && edited.current) {
        event.preventDefault();
        event.currentTarget.blur();
      } else if (event.key === 'Escape' && edited.current) {
        event.preventDefault();
        edited.current = false;
        event.currentTarget.value = displayValue;
      }
    }} />;
}
