import { useState } from 'react';
import { create } from 'zustand';
import { Button } from './Button.tsx';
import { Dialog } from './Dialog.tsx';
import { Field, TextArea } from './Field.tsx';

interface Question {
  title: string;
  body?: string;
  confirm: string;
  danger?: boolean;
  /** Adds a text box. The answer is its text. */
  input?: { label: string; placeholder?: string; initial?: string; required?: boolean };
}

interface Pending extends Question {
  resolve: (answer: string | null) => void;
}

const useAsk = create<{ pending: Pending | null }>(() => ({ pending: null }));

/** Asks the person to confirm. Gives null on cancel, or the typed text ('' without an input). */
export function ask(question: Question): Promise<string | null> {
  useAsk.getState().pending?.resolve(null);
  return new Promise((resolve) => useAsk.setState({ pending: { ...question, resolve } }));
}

export function AskHost() {
  const pending = useAsk((state) => state.pending);
  return pending && <AskDialog key={pending.title} question={pending} />;
}

function AskDialog({ question }: { question: Pending }) {
  const { title, body, confirm, danger, input } = question;
  const [text, setText] = useState(input?.initial ?? '');
  const answer = (value: string | null) => {
    useAsk.setState({ pending: null });
    question.resolve(value);
  };
  const ready = !input?.required || text.trim() !== '';
  return (
    <Dialog title={title} onClose={() => answer(null)}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) answer(text.trim());
        }}
      >
        {body && <p className="whitespace-pre-line text-soft [overflow-wrap:anywhere]">{body}</p>}
        {input && (
          <Field label={input.label}>
            <TextArea
              data-autofocus
              rows={3}
              value={text}
              placeholder={input.placeholder}
              onChange={(event) => setText(event.target.value)}
            />
          </Field>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => answer(null)}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={danger ? 'danger' : 'primary'}
            disabled={!ready}
            data-autofocus={input ? undefined : true}
          >
            {confirm}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
