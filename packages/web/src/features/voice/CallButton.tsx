import { Phone, PhoneOff } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import { hangUp, startCall, useCall } from './store.ts';

export function CallButton() {
  const on = useCall((store) => store.on);
  return (
    <Button
      icon={on ? PhoneOff : Phone}
      variant={on ? 'danger' : 'soft'}
      title={on ? 'End the call' : 'Talk to the app instead of clicking'}
      onClick={on ? hangUp : startCall}
    >
      {on ? 'Hang up' : 'Call'}
    </Button>
  );
}
