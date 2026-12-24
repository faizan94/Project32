import { type RefList, WORKTREE } from '@p32/core';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, errorText } from '../../api/client.ts';
import { keys, queryClient, useProject, useRefs } from '../../api/queries.ts';
import { Button } from '../../design/Button.tsx';
import { Dialog } from '../../design/Dialog.tsx';
import { Field, Input, Select, TextArea } from '../../design/Field.tsx';
import { shortSha } from '../../design/format.ts';
import { Empty, Failed, Loading, Notice } from '../../design/States.tsx';
import { openReview } from '../../state/place.ts';
import { refName } from './review.ts';
import { closeDialog } from './ui.ts';

export function StartDialog() {
  const refs = useRefs();
  const project = useProject();
  return (
    <Dialog title="Start review" onClose={closeDialog}>
      {refs.error && <Failed error={errorText(refs.error)} onRetry={() => void refs.refetch()} />}
      {refs.isPending && <Loading />}
      {refs.data &&
        (refs.data.commits.length === 0 ? (
          <Empty title="Nothing to compare yet">
            {project.data?.isGitRepo === false
              ? 'This folder is not a git repository.'
              : 'This repository has no commits yet.'}
          </Empty>
        ) : (
          <StartForm refs={refs.data} />
        ))}
    </Dialog>
  );
}

function StartForm({ refs }: { refs: RefList }) {
  const current = refs.branches.find((branch) => branch.current)?.name;
  const [base, setBase] = useState(refs.defaultBase);
  const [head, setHead] = useState(current && current !== refs.defaultBase ? current : WORKTREE);
  const [pull, setPull] = useState('');
  const [title, setTitle] = useState('');
  const [intent, setIntent] = useState('');
  const pullNumber = /^\s*#?(\d+)\s*$/.exec(pull)?.[1];
  const pullIsWrong = pull.trim() !== '' && !pullNumber;
  const suggested = pullNumber ? `PR #${pullNumber}` : `${refName(head)} into ${refName(base)}`;

  const start = useMutation({
    mutationFn: async () => {
      const range = pullNumber
        ? await api.pullRequest(Number(pullNumber))
        : { base, headRef: head };
      return api.createReview({
        title: title.trim() || suggested,
        intent: intent.trim(),
        base: range.base,
        head: range.headRef,
      });
    },
    onSuccess: (state) => {
      queryClient.setQueryData(keys.review(state.review.id), state);
      void queryClient.invalidateQueries({ queryKey: keys.reviews });
      closeDialog();
      openReview(state.review.id);
    },
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!pullIsWrong) start.mutate();
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Compare against">
          <RefSelect refs={refs} value={base} disabled={pull.trim() !== ''} onChange={setBase} />
        </Field>
        <Field label="Changes in">
          <RefSelect
            withFiles
            refs={refs}
            value={head}
            disabled={pull.trim() !== ''}
            onChange={setHead}
          />
        </Field>
      </div>
      <Field
        label="Or a pull request number"
        hint={
          pullIsWrong
            ? 'Write only the number, such as 12.'
            : 'Fetched from the origin of this repository.'
        }
      >
        <Input
          inputMode="numeric"
          value={pull}
          placeholder="12"
          onChange={(event) => setPull(event.target.value)}
        />
      </Field>
      <Field label="Title">
        <Input
          autoFocus
          data-autofocus
          value={title}
          placeholder={suggested}
          onChange={(event) => setTitle(event.target.value)}
        />
      </Field>
      <Field
        label="What was this change meant to do?"
        hint="The drift check compares the code with this text."
      >
        <TextArea rows={4} value={intent} onChange={(event) => setIntent(event.target.value)} />
      </Field>
      {start.error && <Notice tone="removed">{errorText(start.error)}</Notice>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={closeDialog}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={start.isPending || pullIsWrong}>
          {start.isPending ? 'Comparing' : 'Start review'}
        </Button>
      </div>
    </form>
  );
}

interface RefSelectProps {
  refs: RefList;
  value: string;
  disabled: boolean;
  /** Also offers the files on disk. */
  withFiles?: boolean;
  onChange: (ref: string) => void;
}

function RefSelect({ refs, value, disabled, withFiles = false, onChange }: RefSelectProps) {
  const known = refs.branches.some((branch) => branch.name === value) || value === WORKTREE;
  return (
    <Select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
      {!known && !refs.commits.some((commit) => commit.sha === value) && (
        <option value={value}>{refName(value)}</option>
      )}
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
