import clsx from 'clsx';
import { X } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { IconButton } from './Button.tsx';

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  /** Leaves out the header and padding. The title is still read by screen readers. */
  bare?: boolean;
}

/** Mount it to open it. The browser traps focus and handles Escape. */
export function Dialog({ title, onClose, children, wide = false, bare = false }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // React's autoFocus runs before the dialog is open, so it has no effect here.
    dialog?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className={clsx(
        'appear mx-auto mt-[12vh] max-h-[76vh] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-panel border border-edge bg-surface text-ink shadow-float open:flex',
        wide ? 'max-w-3xl' : 'max-w-lg',
      )}
    >
      {!bare && (
        <header className="flex items-center justify-between px-5 pt-4">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <IconButton icon={X} label="Close" onClick={onClose} />
        </header>
      )}
      <div className={clsx('min-h-0 flex-1 overflow-auto', !bare && 'px-5 pt-3 pb-5')}>
        {children}
      </div>
    </dialog>
  );
}
