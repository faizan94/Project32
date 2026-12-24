import type { ChangePoint } from '@p32/core';
import { Code } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button } from '../../design/Button.tsx';
import { softMotion } from '../../design/motion.ts';
import { Slot } from '../../plugins/registry.tsx';
import { toggleCode, useChangeUi } from './ui.ts';

/** The changed lines of a point, for who wants to see them. Key C does the same. */
export function PointCode({ point }: { point: ChangePoint }) {
  const open = useChangeUi((ui) => ui.codeOf === point.id);
  const box = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    // It can be below the edge of the page, and then the key would seem to do nothing.
    if (open && !wasOpen.current)
      box.current?.scrollIntoView({
        block: 'start',
        behavior: softMotion() > 0 ? 'smooth' : 'auto',
      });
    wasOpen.current = open;
  }, [open]);
  return (
    <div ref={box} className="space-y-3">
      <Button icon={Code} aria-expanded={open} title="Key: C" onClick={() => toggleCode(point.id)}>
        {open ? 'Hide code' : 'Show code'}
      </Button>
      {open && <Slot name="code" props={{ paths: point.files }} />}
    </div>
  );
}
