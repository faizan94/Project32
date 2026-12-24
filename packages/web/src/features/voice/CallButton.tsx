import { AudioLines } from 'lucide-react';
import { IconButton } from '../../design/Button.tsx';
import { hangUp, startCall, talkTo, useCall } from './store.ts';

export function CallButton() {
  const on = useCall((store) => store.on);
  return (
    <IconButton
      icon={AudioLines}
      label={on ? 'End the talk' : talkTo}
      onClick={on ? hangUp : startCall}
      className={on ? 'bg-accent/15 text-accent! ring-1 ring-accent' : undefined}
    />
  );
}
