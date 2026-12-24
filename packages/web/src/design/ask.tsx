import { create } from 'zustand';
import { Button } from './Button.tsx';
import { Dialog } from './Dialog.tsx';
import { Field, RoomLeft, TextArea } from './Field.tsx';

interface Question {
  title: string;
  body?: string;
  confirm: string;
  danger?: boolean;
  /** Adds a text box. The answer is its text. */
  input?: {
    label: string;
    placeholder?: string;
    initial?: string;
    required?: boolean;
    maxLength?: number;
  };
}

interface Pending extends Question {
  text: string;
  resolve: (answer: string | null) => void;
}

const useAsk = create<{ pending: Pending | null; quiet: boolean }>(() => ({
  pending: null,
  quiet: false,
}));

/** quiet: no button of a question gets the focus, so an Enter meant for something else is safe. */
export const setQuietFocus = (quiet: boolean): void => useAsk.setState({ quiet });

/**
 * Asks the person to confirm. Gives null on cancel, or the typed text ('' without an input).
 * A question that is already open stays, with what was typed. The new one then gives null.
 */
export function ask(question: Question): Promise<string | null> {
  if (openQuestion()) return Promise.resolve(null);
  return new Promise((resolve) =>
    useAsk.setState({
      pending: { ...question, text: question.input?.initial ?? '', resolve },
    }),
  );
}

/** The question on screen, or null. */
export const openQuestion = (): Pending | null => useAsk.getState().pending;

export const typeAnswer = (text: string): void =>
  useAsk.setState(({ pending }) => ({ pending: pending && { ...pending, text } }));

const isReady = ({ input, text }: Pending): boolean => !input?.required || text.trim() !== '';

/** Says yes to the question on screen. False when a needed text is missing. */
export function confirmAnswer(): boolean {
  const pending = openQuestion();
  if (!pending || !isReady(pending)) return false;
  useAsk.setState({ pending: null });
  pending.resolve(pending.text.trim());
  return true;
}

export function cancelAnswer(): void {
  const pending = openQuestion();
  useAsk.setState({ pending: null });
  pending?.resolve(null);
}

export function AskHost() {
  const pending = useAsk((state) => state.pending);
  return pending && <AskDialog key={pending.title} question={pending} />;
}

function AskDialog({ question }: { question: Pending }) {
  const { title, body, confirm, danger, input, text } = question;
  const quiet = useAsk((state) => state.quiet);
  const first = input ? 'text' : quiet ? 'none' : danger ? 'cancel' : 'confirm';
  return (
    <Dialog title={title} onClose={cancelAnswer}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          confirmAnswer();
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
              maxLength={input.maxLength}
              onChange={(event) => typeAnswer(event.target.value)}
            />
            {input.maxLength && <RoomLeft text={text} max={input.maxLength} />}
          </Field>
        )}
        <div className="flex justify-end gap-2">
          <Button
            variant="ghost"
            onClick={cancelAnswer}
            // Enter must not delete something by accident.
            data-autofocus={first === 'cancel' || undefined}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant={danger ? 'danger' : 'primary'}
            disabled={!isReady(question)}
            data-autofocus={first === 'confirm' || undefined}
          >
            {confirm}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
