import { type RefList, WORKTREE } from '@p32/core';
import { useState } from 'react';
import { Input, Select } from '../../design/Field.tsx';
import { shortSha } from '../../design/format.ts';
import { filterChoices, refChoices } from './branches.ts';

interface RefSelectProps {
  label: string;
  refs: RefList;
  value: string;
  disabled?: boolean;
  /** Also offers the files on disk. */
  withFiles?: boolean;
  onChange: (ref: string) => void;
}

/** A shorter list is read faster than it is filtered. */
const LONG = 12;
const ROWS = 7;

/** Picks a branch, a commit or the files on disk. While the person filters, the list is open. */
export function RefSelect({
  label,
  refs,
  value,
  disabled = false,
  withFiles = false,
  onChange,
}: RefSelectProps) {
  const [filter, setFilter] = useState('');
  const files = { value: WORKTREE, label: 'Files on disk', group: '' };
  const all = [...(withFiles ? [files] : []), ...refChoices(refs)];
  const isFiltering = filter.trim() !== '' && !disabled;
  const found = isFiltering ? filterChoices(all, filter) : all;
  const groups = [...Map.groupBy(found, (choice) => choice.group)];
  const isListed = found.some((choice) => choice.value === value);
  const chosen = all.find((choice) => choice.value === value)?.label ?? shortSha(value);
  const close = () => setFilter('');
  return (
    <span className="block space-y-1.5">
      {all.length > LONG && (
        <Input
          aria-label={`Filter: ${label}`}
          placeholder="Type to filter"
          disabled={disabled}
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || !isFiltering) return;
            // Enter takes the first one. It must not start the review.
            event.preventDefault();
            const [first] = found;
            if (!first) return;
            onChange(first.value);
            close();
          }}
        />
      )}
      {found.length === 0 ? (
        <span className="block text-xs text-changed">Nothing fits that text.</span>
      ) : (
        <Select
          aria-label={label}
          value={value}
          disabled={disabled}
          size={isFiltering ? ROWS : undefined}
          className={isFiltering ? 'h-auto! py-1' : undefined}
          onChange={(event) => onChange(event.target.value)}
          onClick={(event) => {
            if (isFiltering && event.target instanceof HTMLOptionElement) close();
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || !isFiltering) return;
            event.preventDefault();
            close();
          }}
        >
          {!isListed && !isFiltering && <option value={value}>{chosen}</option>}
          {groups.map(([group, choices]) => {
            const options = choices.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ));
            if (!group) return options;
            return (
              <optgroup key={group} label={group}>
                {options}
              </optgroup>
            );
          })}
        </Select>
      )}
      {isFiltering && <span className="block truncate text-xs text-faint">Chosen: {chosen}</span>}
    </span>
  );
}
