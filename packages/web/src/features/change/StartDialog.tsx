import { EMPTY, type ProjectInfo, type PullRequestRefs, type RefList, WORKTREE } from '@p32/core';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useAi } from '../../api/ai.ts';
import { errorText } from '../../api/client.ts';
import { useFreshRefs, useFreshReviews, useProject } from '../../api/queries.ts';
import { AiOff } from '../../design/AiOff.tsx';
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
import { defaultTitle, lastApproval, reviewLine, reviewScope, sinceLabel } from './refNames.ts';
import { keepRequest, keptRequest } from './requestText.ts';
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
    <Dialog title="Review a change" onClose={closeDialog}>
      {error && <Failed error={errorText(error)} onRetry={retry} />}
      {!error && !isRead && <Loading />}
      {isRead && project.data && refs.data && reviews.data && (
        <StartForm
          refs={refs.data}
          project={project.data}
          approved={lastApproval(refs.data.commits, reviews.data)}
        />
      )}
    </Dialog>
  );
}

interface StartFormProps {
  refs: RefList;
  project: ProjectInfo;
  approved: string | undefined;
}

function StartForm({ refs, project, approved }: StartFormProps) {
  const context = useRefContext();
  const { plainFolder } = context;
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
  const [intent, setIntent] = useState(() => keptRequest(project.root));
  const [isChanging, setChanging] = useState(false);
  const ai = useAi();

  const withPull = kind === 'compare' && pull.trim() !== '';
  const pullNumber = withPull ? /^\s*#?(\d+)\s*$/.exec(pull)?.[1] : undefined;
  const pullIsWrong = withPull && !pullNumber;
  const read = fetched && fetched.number === Number(pullNumber) ? fetched.refs : undefined;
  const same = kind === 'compare' && !withPull ? sameSides(base, head, refs) : '';
  const onDisk =
    kind === 'compare' && !withPull && head === WORKTREE
      ? nothingOnDisk(base, refs, !project.dirty)
      : '';
  const range = kind === 'whole' ? { base: EMPTY, head: whole } : { base, head };
  const pullName = pullNumber && `PR #${pullNumber}`;
  const suggested = defaultTitle(intent, pullName || reviewScope(range.base, range.head, context));
  // Uncommitted work is easy to miss, and then nobody reviews it.
  const leavesOut = project.dirty && kind === 'compare' && !withPull && head === current;

  const running = useRef<AbortController>(undefined);
  // Every way to close the dialog cancels the start.
  useEffect(() => () => running.current?.abort(), []);
  const form = useRef<HTMLFormElement>(null);
  // The form comes after the dialog opened, so it takes the focus itself.
  useEffect(() => {
    const field = form.current?.querySelector('textarea');
    field?.focus();
    // Text from last time goes on at its end.
    field?.setSelectionRange(field.value.length, field.value.length);
  }, []);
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
      keepRequest(project.root, '');
      closeDialog();
      const { id } = state.review;
      openReview(id);
      if (ai.ready) void draftChange(id, ai.model);
      else void goOnWithoutAi(id);
    },
  });

  const why = pullIsWrong
    ? 'Write only the number of the pull request, such as 12.'
    : same ||
      (!ai.ready && !ai.reason && 'Checking if the AI can be used.') ||
      (ai.ready && intent.trim() === '' && 'Write what you asked for first.') ||
      '';

  return (
    <form
      ref={form}
      // The row with "Start" reaches the edge of the dialog, and stays in sight in a long form.
      // Sticky counts from inside the padding of the dialog, so the row sticks 5 units lower.
      className="-mb-5 space-y-4"
      // An error is about what was filled in before.
      onChange={() => start.error && start.reset()}
      onSubmit={(event) => {
        event.preventDefault();
        if (!why && !start.isPending) start.mutate();
      }}
    >
      <Field
        label="What did you ask for?"
        hint="One sentence for each thing you asked for. The examples are made from these."
      >
        <TextArea
          rows={3}
          value={intent}
          maxLength={MAX_TEXT}
          onChange={(event) => {
            setIntent(event.target.value);
            keepRequest(project.root, event.target.value);
          }}
        />
        <RoomLeft text={intent} max={MAX_TEXT} />
      </Field>
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          {pullName ? `Review ${pullName}.` : reviewLine(range.base, range.head, context)}
        </p>
        <Button aria-expanded={isChanging} onClick={() => setChanging(!isChanging)}>
          Change
        </Button>
      </div>
      {isChanging && (
        // The row with "Start" lies over the end, so a field that gets the focus stops above it.
        <div className="space-y-4 **:scroll-mb-24">
          {canCompare && (
            <Segmented
              label="What to review"
              value={kind}
              onChange={setKind}
              options={[
                { value: 'compare', label: 'What changed' },
                { value: 'whole', label: 'Everything in the project' },
              ]}
            />
          )}
          {kind === 'whole' && (
            <p className="text-soft">Every file counts as new. Nothing is compared.</p>
          )}
          {kind === 'whole' && !plainFolder && (
            <Field label="Review everything in">
              <RefSelect
                label="Review everything in"
                withFiles
                refs={refs}
                value={whole}
                onChange={setWhole}
              />
            </Field>
          )}
          {kind === 'compare' && plainFolder && (
            <Field
              label="Which changes"
              hint="A snapshot remembers how the folder looked. Search has a command to save one. Signing off saves one too."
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
                <Field label="Review">
                  <RefSelect
                    label="Review"
                    withFiles
                    refs={refs}
                    value={head}
                    disabled={withPull}
                    onChange={setHead}
                  />
                </Field>
                <Field label="Compared with">
                  <RefSelect
                    label="Compared with"
                    refs={refs}
                    value={base}
                    disabled={withPull}
                    onChange={setBase}
                  />
                </Field>
              </div>
              <Field
                label="Or a pull request number"
                hint="Its code is downloaded from where this project is shared, such as GitHub."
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
        </div>
      )}
      {onDisk && !same && <Notice tone="changed">{onDisk}</Notice>}
      {leavesOut && (
        <Notice tone="changed">
          Some work in this folder is not committed yet, so it is not part of this review. To
          include it, press &quot;Change&quot; and pick &quot;Files on disk&quot;.
        </Notice>
      )}
      {kind === 'compare' && read?.note && (
        <Notice tone="changed">{read.note} Press &quot;Start&quot; again to go on.</Notice>
      )}
      {ai.ready && (
        <p className="text-xs text-faint">The code of this change is sent to Claude to be read.</p>
      )}
      {!ai.ready && ai.reason && (
        <AiOff reason={`The AI cannot read it now, so you decide by the files. ${ai.reason}`} />
      )}
      {start.error && <Notice tone="removed">{errorText(start.error)}</Notice>}
      <div className="sticky -bottom-5 flex items-center justify-end gap-3 bg-surface pt-3 pb-5">
        <p id="why-not" role="status" className="min-w-0 flex-1 text-right text-soft">
          {why}
        </p>
        <Button
          type="submit"
          variant="primary"
          aria-describedby="why-not"
          disabled={start.isPending || why !== ''}
        >
          {start.isPending ? 'Starting' : 'Start'}
        </Button>
      </div>
    </form>
  );
}
