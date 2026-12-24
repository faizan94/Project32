import { X } from 'lucide-react';
import { create } from 'zustand';
import { IconButton } from './Button.tsx';
import { type Tone } from './tone.ts';
import { Notice } from './States.tsx';

interface Toast {
  id: number;
  text: string;
  tone: Tone;
}

/** Errors stay until the person closes them. */
const SHOW_MS = 5000;
let nextId = 0;
const useToasts = create<{ toasts: Toast[] }>(() => ({ toasts: [] }));

export function toast(text: string, tone: Tone = 'neutral'): void {
  const id = nextId++;
  // The same text again replaces the first one, so errors do not pile up.
  useToasts.setState(({ toasts }) => ({
    toasts: [...toasts.filter((item) => item.text !== text), { id, text, tone }],
  }));
  if (tone !== 'removed') setTimeout(() => close(id), SHOW_MS);
}

/** Tells the listener about every new message. Returns a function that stops it. */
export const onToast = (listener: (item: Toast) => void): (() => void) =>
  useToasts.subscribe(({ toasts }, before) => {
    const last = toasts.at(-1);
    if (last && !before.toasts.includes(last)) listener(last);
  });

const close = (id: number): void =>
  useToasts.setState(({ toasts }) => ({ toasts: toasts.filter((item) => item.id !== id) }));

/** right keeps the messages clear of a panel on that side. */
export function ToastHost({ right }: { right: number }) {
  const toasts = useToasts((state) => state.toasts);
  return (
    <div
      aria-live="polite"
      style={{ right }}
      className="pointer-events-none fixed top-15 left-0 z-50 flex flex-col items-center gap-2 px-3"
    >
      {toasts.map((item) => (
        <div key={item.id} className="appear max-w-lg rounded-control bg-surface shadow-float">
          <Notice tone={item.tone}>
            <div className="flex items-start gap-2">
              <span className="min-w-0 flex-1">{item.text}</span>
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
