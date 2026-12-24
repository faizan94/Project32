import { type RefList, WORKTREE } from '@p32/core';
import { Select } from '../../design/Field.tsx';
import { shortSha } from '../../design/format.ts';

interface RefSelectProps {
  refs: RefList;
  value: string;
  disabled?: boolean;
  /** Also offers the files on disk. */
  withFiles?: boolean;
  onChange: (ref: string) => void;
}

/** Picks a branch, a commit or the files on disk. */
export function RefSelect({
  refs,
  value,
  disabled = false,
  withFiles = false,
  onChange,
}: RefSelectProps) {
  const known =
    (withFiles && value === WORKTREE) ||
    refs.branches.some((branch) => branch.name === value) ||
    refs.commits.some((commit) => commit.sha === value);
  return (
    <Select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
      {!known && <option value={value}>{shortSha(value)}</option>}
      {withFiles && <option value={WORKTREE}>Working files</option>}
      <optgroup label="Branches">
        {refs.branches.map((branch) => (
          <option key={branch.name} value={branch.name}>
            {branch.name}
          </option>
        ))}
      </optgroup>
      <optgroup label="Commits">
        {refs.commits.map((commit) => (
          <option key={commit.sha} value={commit.sha}>
            {shortSha(commit.sha)} {commit.subject}
          </option>
        ))}
      </optgroup>
    </Select>
  );
}
