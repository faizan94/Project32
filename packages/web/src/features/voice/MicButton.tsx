import clsx from 'clsx';
import { Mic } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { IconButton } from '../../design/Button.tsx';
import { toast } from '../../design/toast.tsx';
import type { SlotProps } from '../../plugins/types.ts';
import { canDictate, listen } from './recognition.ts';

/** Speak instead of type. Hidden when the browser cannot do it. */
export function MicButton({ onText }: SlotProps['dictation']) {
  const [listening, setListening] = useState(false);
  const stop = useRef<() => void>(undefined);
  useEffect(() => () => stop.current?.(), []);
  if (!canDictate) return null;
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
