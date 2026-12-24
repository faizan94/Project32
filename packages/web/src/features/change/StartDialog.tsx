import { EMPTY, type PullRequestRefs, type RefList, WORKTREE } from '@p32/core';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useAi } from '../../api/ai.ts';
import { errorText } from '../../api/client.ts';
import { useFreshRefs, useFreshReviews, useProject } from '../../api/queries.ts';
import { Button } from '../../design/Button.tsx';
import { Dialog } from '../../design/Dialog.tsx';
import { Field, Input, RoomLeft, Select, TextArea } from '../../design/Field.tsx';
import { Segmented } from '../../design/Segmented.tsx';
import { Failed, Loading, Notice } from '../../design/States.tsx';
import { openReview } from '../../state/place.ts';
import { defaultRange, nothingOnDisk, sameSides } from './branches.ts';
import { BranchUpdate } from './BranchUpdate.tsx';
import { draftChange, goOnWithoutAi } from './draft.ts';
import { MAX_TEXT, MAX_TITLE } from './limits.ts';
import { RefSelect } from './RefSelect.tsx';
import { lastApproval, reviewScope, sinceLabel } from './refNames.ts';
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
    <Dialog title="Start a change" onClose={closeDialog}>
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
  const { data: project } = useProject();
  const current = refs.branches.find((branch) => branch.current)?.name;
  const usual = defaultRange(refs, WORKTREE);
  const canCompare = refs.commits.length > 0;
  const [kind, setKind] = useState<Kind>(canCompare ? 'compare' : 'whole');
  const [base, setBase] = useState(
    plainFolder ? (approved ?? refs.commits[0]?.sha ?? EMPTY) : usual.base,
  );
  const [head, setHead] = useState(plainFolder ? WORKTREE : usual.head);
  const [whole, setWhole] = useState(plainFolder ? WORKTREE : (current ?? WORKTREE));
  const [pull, setPull] = useState('');
  const [title, setTitle] = useState('');
  const [fetched, setFetched] = useState<{ number: number; refs: PullRequestRefs }>();
  const [intent, setIntent] = useState('');
  const ai = useAi();
  const needsIntent = ai.ready && intent.trim() === '';

  const withPull = kind === 'compare' && pull.trim() !== '';
  const pullNumber = withPull ? /^\s*#?(\d+)\s*$/.exec(pull)?.[1] : undefined;
  const pullIsWrong = withPull && !pullNumber;
  const read = fetched && fetched.number === Number(pullNumber) ? fetched.refs : undefined;
  const same = kind === 'compare' && !withPull ? sameSides(base, head, refs) : '';
  const onDisk =
    kind === 'compare' && !withPull && head === WORKTREE
      ? nothingOnDisk(base, refs, project?.dirty === false)
      : '';
  const range = kind === 'whole' ? { base: EMPTY, head: whole } : { base, head };
  const suggested = pullNumber ? `PR #${pullNumber}` : reviewScope(range.base, range.head, context);

  const running = useRef<AbortController>(undefined);
  // Every way to close the dialog cancels the start.
  useEffect(() => () => running.current?.abort(), []);
  const form = useRef<HTMLFormElement>(null);
  // The form comes after the dialog opened, so it takes the focus itself.
  useEffect(() => form.current?.querySelector<HTMLElement>('textarea')?.focus(), []);
  const start = useMutation({
    mutationFn: () => {
      const controller = new AbortController();
      running.current = controller;
      return startReview(
        { title: (title.trim() || suggested).slice(0, MAX_TITLE), intent: intent.trim(), ...range },
        pullNumber
          ? {
              number: Number(pullNumber),
              read,
              onNote: (found) => setFetched({ number: Number(pullNumber), refs: found }),
            }
          : undefined,
        controller.signal,
      );
    },
    onSuccess: (state) => {
      if (!state) return;
      closeDialog();
      const { id } = state.review;
      openReview(id);
      if (ai.ready) void draftChange(id, ai.model);
      else void goOnWithoutAi(id);
    },
  });

  const startLabel = ai.ready ? 'Start, the AI reads the change' : 'Start without AI';

  return (
    <form
      ref={form}
      className="space-y-4"
      // An error is about what was filled in before.
      onChange={() => start.error && start.reset()}
      onSubmit={(event) => {
        event.preventDefault();
        if (!pullIsWrong && !same && !needsIntent) start.mutate();
      }}
    >
      <Field
        label="What did you want?"
        hint={
          ai.ready
            ? 'One sentence for each thing you asked for. The examples are made from these.'
            : `The AI cannot read it now, so you decide by the files. ${ai.reason}`
        }
      >
        <TextArea
          rows={3}
          value={intent}
          maxLength={MAX_TEXT}
          onChange={(event) => setIntent(event.target.value)}
        />
        <RoomLeft text={intent} max={MAX_TEXT} />
      </Field>
      {canCompare && (
        <Segmented
          label="What to look at"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'compare', label: plainFolder ? 'What changed' : 'Compare' },
            {
              value: 'whole',
              label: plainFolder ? 'Everything in the folder' : 'Look at the whole thing',
            },
          ]}
        />
      )}
      {kind === 'whole' && (
        <p className="text-soft">
          {plainFolder
            ? 'Every file in this folder is part of it.'
            : 'Every file counts as new. Nothing is compared.'}
        </p>
      )}
      {kind === 'whole' && !plainFolder && (
        <Field label="Look at everything in">
          <RefSelect
            label="Look at everything in"
            withFiles
            refs={refs}
            value={whole}
            onChange={setWhole}
          />
        </Field>
      )}
      {kind === 'compare' && plainFolder && (
        <Field
          label="What changed"
          hint="A snapshot remembers how the folder looked. Save one from the command palette. Signing saves one too."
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
              <RefSelect
                label="Compare against"
                refs={refs}
                value={base}
                disabled={withPull}
                onChange={setBase}
              />
            </Field>
            <Field label="Changes in">
              <RefSelect
                label="Changes in"
                withFiles
                refs={refs}
                value={head}
                disabled={withPull}
                onChange={setHead}
              />
            </Field>
          </div>
          {onDisk && !same && <Notice tone="changed">{onDisk}</Notice>}
          {same && <Notice tone="changed">{same}</Notice>}
          {project?.dirty && !withPull && head === current && (
            <p className="text-xs text-faint">
              Your files on disk differ from the last commit. Pick &quot;Files on disk&quot; to
              include those too.
            </p>
          )}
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
          {read?.note && (
            <Notice tone="changed">{read.note} Press &quot;Start&quot; again to go on.</Notice>
          )}
        </>
      )}
      {!plainFolder && <BranchUpdate refs={refs} />}
      <Field label="Title">
        <Input
          value={title}
          maxLength={MAX_TITLE}
          placeholder={suggested}
          onChange={(event) => setTitle(event.target.value)}
        />
        <RoomLeft text={title} max={MAX_TITLE} />
      </Field>
      {start.error && <Notice tone="removed">{errorText(start.error)}</Notice>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={closeDialog}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="primary"
          disabled={start.isPending || pullIsWrong || same !== '' || needsIntent}
        >
          {start.isPending ? 'Reading' : startLabel}
        </Button>
      </div>
    </form>
  );
}
