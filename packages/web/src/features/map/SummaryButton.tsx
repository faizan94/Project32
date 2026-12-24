import { Pencil } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import type { ToolProps } from '../../plugins/types.ts';
import { askText } from './askText.ts';

/** Lets the person write or change the line on a box. Goals have their own form. */
export function SummaryButton({ target }: ToolProps) {
  if (target.kind !== 'box' || target.box.kind === 'goal' || target.path) return null;
  const { box } = target;
  return (
    <Button icon={Pencil} onClick={() => void askText(box, 'summaries')}>
      {box.summary ? 'Edit description' : 'Describe'}
    </Button>
  );
}
