import { X } from 'lucide-react';
import { create } from 'zustand';
import { Button, IconButton } from './Button.tsx';
import { type Tone } from './tone.ts';
import { Notice } from './States.tsx';

interface Toast {
  id: number;
  text: string;
  tone: Tone;
  action?: ToastAction | undefined;
}

/** One thing the person can still do about it, such as undo. */
interface ToastAction {
  label: string;
  run: () => void;
}

/** Errors stay until the person closes them. */
const SHOW_MS = 5000;
let nextId = 0;
const useToasts = create<{ toasts: Toast[] }>(() => ({ toasts: [] }));

export function toast(text: string, tone: Tone = 'neutral', action?: ToastAction): void {
  const id = nextId++;
  // The same text again replaces the first one, so errors do not pile up.
  useToasts.setState(({ toasts }) => ({
    toasts: [...toasts.filter((item) => item.text !== text), { id, text, tone, action }],
  }));
  if (tone !== 'removed') setTimeout(() => close(id), SHOW_MS);
}

/** Tells the listener about every new message. Returns a function that stops it. */
export const onToast = (listener: (item: Toast) => void): (() => void) =>
  useToasts.subscribe(({ toasts }, before) => {
    const last = toasts.at(-1);
    if (last && !before.toasts.includes(last)) listener(last);
  });

export const isShown = (text: string): boolean =>
  useToasts.getState().toasts.some((item) => item.text === text);

/** Takes a message away when it is no longer true. */
export const dismiss = (text: string): void =>
  useToasts.setState(({ toasts }) => ({ toasts: toasts.filter((item) => item.text !== text) }));

const close = (id: number): void =>
  useToasts.setState(({ toasts }) => ({ toasts: toasts.filter((item) => item.id !== id) }));

/**
 * Just above the decision bar and right of the list, so a message covers no heading, list or button.
 * right keeps it clear of a panel on that side.
 */
export function ToastHost({ right }: { right: number }) {
  const toasts = useToasts((state) => state.toasts);
  return (
    <div
      aria-live="polite"
      style={{ right }}
      className="pointer-events-none absolute bottom-15 left-80 z-50 flex flex-col items-center gap-2 px-3 xl:left-90"
    >
      {toasts.map((item) => (
        <div key={item.id} className="appear max-w-lg rounded-control bg-surface shadow-float">
          <Notice tone={item.tone}>
            <div className="flex items-start gap-2">
              <span className="min-w-0 flex-1">{item.text}</span>
              {item.action && (
                <Button
                  variant="ghost"
                  className="pointer-events-auto -my-1.5"
                  onClick={() => {
                    close(item.id);
                    item.action?.run();
                  }}
                >
                  {item.action.label}
                </Button>
              )}
              {item.tone === 'removed' && (
                <IconButton
                  icon={X}
                  label="Close message"
                  className="pointer-events-auto -my-1 -mr-1.5"
                  onClick={() => close(item.id)}
                />
              )}
            </div>
          </Notice>
        </div>
      ))}
    </div>
  );
}
