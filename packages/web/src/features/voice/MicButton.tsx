import clsx from 'clsx';
import { Mic } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { IconButton } from '../../design/Button.tsx';
import { toast } from '../../design/toast.tsx';
import type { SlotProps } from '../../plugins/types.ts';
import { canDictate, listen } from './recognition.ts';
import { useCall } from './store.ts';

/**
 * Speak instead of type. Hidden when the browser cannot do it, and on a call: the browser listens
 * for one part at a time, and the call already takes text for a dialog.
 */
export function MicButton({ onText }: SlotProps['dictation']) {
  const [listening, setListening] = useState(false);
  const stop = useRef<() => void>(undefined);
  const onCall = useCall((store) => store.on);
  // Runs when a call starts, and when the button goes away.
  useEffect(() => () => stop.current?.(), [onCall]);
  if (!canDictate || onCall) return null;
  const toggle = () => {
    if (listening) return stop.current?.();
    setListening(true);
    stop.current = listen({
      onText,
      onError: (message) => toast(message, 'removed'),
      onEnd: () => setListening(false),
    });
  };
  return (
    <IconButton
      icon={Mic}
      label={listening ? 'Stop listening' : 'Speak'}
      aria-pressed={listening}
      onClick={toggle}
      className={clsx(listening && 'animate-pulse bg-removed/15 text-removed')}
    />
  );
}
