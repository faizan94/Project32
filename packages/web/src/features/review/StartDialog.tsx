import { EMPTY, type RefList, WORKTREE } from '@p32/core';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { errorText } from '../../api/client.ts';
import { useFreshRefs, useFreshReviews, useProject } from '../../api/queries.ts';
import { Button } from '../../design/Button.tsx';
import { Dialog } from '../../design/Dialog.tsx';
import { Field, Input, Select, TextArea } from '../../design/Field.tsx';
import { Segmented } from '../../design/Segmented.tsx';
import { Failed, Loading, Notice } from '../../design/States.tsx';
import { openReview } from '../../state/place.ts';
import { RefSelect } from './RefSelect.tsx';
import { lastApproval, reviewScope, sinceLabel } from './review.ts';
import { startReview } from './startReview.ts';
import { closeDialog } from './ui.ts';
import { useRefContext } from './useRefContext.ts';

type Kind = 'compare' | 'whole';

export function StartDialog() {
  // The form picks its defaults once, so it waits until the branches are read again.
  const refs = useFreshRefs();
  const project = useProject();
  const reviews = useFreshReviews();
  const error = refs.error ?? project.error ?? reviews.error;
  const retry = () => {
    void refs.refetch();
    void project.refetch();
    void reviews.refetch();
  };
  const isRead = refs.isFetchedAfterMount && reviews.isFetchedAfterMount && project.data;
  return (
    <Dialog title="Start review" onClose={closeDialog}>
      {error && <Failed error={errorText(error)} onRetry={retry} />}
      {!error && !isRead && <Loading />}
      {isRead && refs.data && reviews.data && (
        <StartForm refs={refs.data} approved={lastApproval(refs.data.commits, reviews.data)} />
      )}
    </Dialog>
  );
}

function StartForm({ refs, approved }: { refs: RefList; approved: string | undefined }) {
  const context = useRefContext();
  const { plainFolder } = context;
  const current = refs.branches.find((branch) => branch.current)?.name;
  const canCompare = refs.commits.length > 0;
  const [kind, setKind] = useState<Kind>(canCompare ? 'compare' : 'whole');
  const [base, setBase] = useState(
    plainFolder ? (approved ?? refs.commits[0]?.sha ?? EMPTY) : refs.defaultBase,
  );
  const [head, setHead] = useState(
    current && current !== refs.defaultBase && !plainFolder ? current : WORKTREE,
  );
  const [whole, setWhole] = useState(plainFolder ? WORKTREE : (current ?? WORKTREE));
  const [pull, setPull] = useState('');
  const [title, setTitle] = useState('');
  const [intent, setIntent] = useState('');

  const withPull = kind === 'compare' && pull.trim() !== '';
  const pullNumber = withPull ? /^\s*#?(\d+)\s*$/.exec(pull)?.[1] : undefined;
  const pullIsWrong = withPull && !pullNumber;
  const range = kind === 'whole' ? { base: EMPTY, head: whole } : { base, head };
  const suggested = pullNumber ? `PR #${pullNumber}` : reviewScope(range.base, range.head, context);

  const running = useRef<AbortController>(undefined);
  // Every way to close the dialog cancels the start.
  useEffect(() => () => running.current?.abort(), []);
  const form = useRef<HTMLFormElement>(null);
  // The form comes after the dialog opened, so it takes the focus itself.
  useEffect(
    () =>
      form.current
        ?.querySelector<HTMLElement>('[aria-checked=true], input, select, textarea')
        ?.focus(),
    [],
  );
  const start = useMutation({
    mutationFn: () => {
      const controller = new AbortController();
      running.current = controller;
      return startReview(
        { title: title.trim() || suggested, intent: intent.trim(), ...range },
        pullNumber ? Number(pullNumber) : undefined,
        controller.signal,
      );
    },
    onSuccess: (state) => {
      if (!state) return;
      closeDialog();
      openReview(state.review.id);
    },
  });

  return (
    <form
      ref={form}
      className="space-y-4"
      // An error is about what was filled in before.
      onChange={() => start.error && start.reset()}
      onSubmit={(event) => {
        event.preventDefault();
        if (!pullIsWrong) start.mutate();
      }}
    >
      {canCompare && (
        <Segmented
          label="What to review"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'compare', label: plainFolder ? 'What changed' : 'Compare' },
            {
              value: 'whole',
              label: plainFolder ? 'Everything in the folder' : 'Review the whole thing',
            },
          ]}
        />
      )}
      {kind === 'whole' && (
        <p className="text-soft">
          {plainFolder
            ? 'Every file in this folder is part of the review.'
            : 'Every file counts as new. Nothing is compared.'}
        </p>
      )}
      {kind === 'whole' && !plainFolder && (
        <Field label="Review everything in">
          <RefSelect withFiles refs={refs} value={whole} onChange={setWhole} />
        </Field>
      )}
      {kind === 'compare' && plainFolder && (
        <Field
          label="What changed"
          hint="A snapshot remembers how the folder looked. Save one from the command palette. Approving a review saves one too."
        >
          <Select value={base} onChange={(event) => setBase(event.target.value)}>
            {refs.commits.map((snapshot) => (
              <option key={snapshot.sha} value={snapshot.sha}>
                {sinceLabel(snapshot, approved)}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {kind === 'compare' && !plainFolder && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Compare against">
              <RefSelect refs={refs} value={base} disabled={withPull} onChange={setBase} />
            </Field>
            <Field label="Changes in">
              <RefSelect
                withFiles
                refs={refs}
                value={head}
                disabled={withPull}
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
        </>
      )}
      <Field label="Title">
        <Input
          value={title}
          placeholder={suggested}
          onChange={(event) => setTitle(event.target.value)}
        />
      </Field>
      <Field
        label={`What ${kind === 'whole' ? 'is this code' : 'was this change'} meant to do?`}
        hint="You can leave it empty and let the AI explain it first."
      >
        <TextArea rows={3} value={intent} onChange={(event) => setIntent(event.target.value)} />
      </Field>
      {start.error && <Notice tone="removed">{errorText(start.error)}</Notice>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={closeDialog}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={start.isPending || pullIsWrong}>
          {start.isPending ? 'Reading' : 'Start review'}
        </Button>
      </div>
    </form>
  );
}
