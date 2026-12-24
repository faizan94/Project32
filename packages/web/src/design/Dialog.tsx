import clsx from 'clsx';
import { X } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { create } from 'zustand';
import { IconButton } from './Button.tsx';

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  /** Leaves out the header and padding. The title is still read by screen readers. */
  bare?: boolean;
}

const useOpenDialogs = create<{ dialogs: HTMLDialogElement[] }>(() => ({ dialogs: [] }));

/** The dialog in front. Everything outside it is blocked, so a part that must stay usable moves in. */
export const useTopDialog = (): HTMLDialogElement | null =>
  useOpenDialogs(({ dialogs }) => dialogs.at(-1) ?? null);

/** Mount it to open it. The browser traps focus and handles Escape. */
export function Dialog({ title, onClose, children, wide = false, bare = false }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    // React's autoFocus runs before the dialog is open, so it has no effect here.
    // The browser would pick the first button. Then Enter closes the dialog.
    (dialog.querySelector<HTMLElement>('[data-autofocus]') ?? dialog).focus();
    useOpenDialogs.setState(({ dialogs }) => ({ dialogs: [...dialogs, dialog] }));
    return () => {
      useOpenDialogs.setState(({ dialogs }) => ({
        dialogs: dialogs.filter((open) => open !== dialog),
      }));
      dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className="h-full max-h-none w-full max-w-none bg-transparent px-4 pt-[12vh] text-ink outline-none"
    >
      <div
        className={clsx(
          'appear mx-auto flex max-h-[76vh] flex-col overflow-hidden rounded-panel border border-edge bg-surface shadow-float',
          wide ? 'max-w-3xl' : 'max-w-lg',
        )}
      >
        {!bare && (
          <header className="flex items-center justify-between px-5 pt-4">
            <h2 className="text-title font-semibold">{title}</h2>
            <IconButton icon={X} label="Close" onClick={onClose} />
          </header>
        )}
        <div className={clsx('min-h-0 flex-1 overflow-auto', !bare && 'px-5 pt-3 pb-5')}>
          {children}
        </div>
      </div>
    </dialog>
  );
}
