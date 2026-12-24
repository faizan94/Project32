import type { Box } from '@p32/core';
import { useState } from 'react';
import { create } from 'zustand';
import { editOverlay } from '../../api/overlay.ts';
import { Button } from '../../design/Button.tsx';
import { Dialog } from '../../design/Dialog.tsx';
import { Field, Input, TextArea } from '../../design/Field.tsx';
import { go } from '../../state/place.ts';
import { goalBox, putGoal } from './edits.ts';

const useGoalDialog = create<{ open: boolean; goal: Box | null }>(() => ({
  open: false,
  goal: null,
}));

/** Opens the form for a new goal, or to change one. */
export const editGoal = (goal: Box | null): void => useGoalDialog.setState({ open: true, goal });
const close = (): void => useGoalDialog.setState({ open: false });

export function GoalDialog() {
  const { open, goal } = useGoalDialog();
  return open && <GoalForm goal={goal} />;
}

function GoalForm({ goal }: { goal: Box | null }) {
  const [title, setTitle] = useState(goal?.title ?? '');
  const [why, setWhy] = useState(goal?.summary ?? '');
  const save = () => {
    const next = goal
      ? { ...goal, title: title.trim(), summary: why.trim() }
      : goalBox(crypto.randomUUID(), title.trim(), why.trim());
    editOverlay((overlay) => putGoal(overlay, next));
    if (!goal) go({ floor: 'business', selection: { kind: 'box', id: next.id }, tool: null });
    close();
  };
  return (
    <Dialog title={goal ? 'Edit goal' : 'Add goal'} onClose={close}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (title.trim()) save();
        }}
      >
        <Field label="What do we want?">
          <Input
            data-autofocus
            value={title}
            placeholder="Customers pay per use"
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>
        <Field label="Why?">
          <TextArea rows={3} value={why} onChange={(event) => setWhy(event.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={title.trim() === ''}>
            {goal ? 'Save' : 'Add goal'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
