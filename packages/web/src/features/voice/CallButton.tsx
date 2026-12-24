import { AudioLines, X } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import { hangUp, startCall, talkTo, useCall } from './store.ts';

export function CallButton() {
  const on = useCall((store) => store.on);
  return (
    <Button
      icon={on ? X : AudioLines}
      variant={on ? 'danger' : 'soft'}
      aria-label={on ? 'End talk' : talkTo}
      title={on ? 'End the talk' : `${talkTo} instead of clicking`}
      onClick={on ? hangUp : startCall}
    >
      {on ? 'End talk' : 'Talk'}
    </Button>
  );
}
