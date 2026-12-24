import clsx from 'clsx';
import { onRovingKey, rovingTab } from './roving.ts';

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string; hint?: string }[];
  onChange: (value: T) => void;
}

/** A small switch between a few choices. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: SegmentedProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onRovingKey}
      className="flex rounded-control bg-canvas p-0.5"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={rovingTab(option.value === value)}
          title={option.hint}
          onClick={() => onChange(option.value)}
          className={clsx(
            'h-7 rounded-small px-3 font-medium transition-colors',
            option.value === value ? 'bg-hover text-ink' : 'text-faint hover:text-ink',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
