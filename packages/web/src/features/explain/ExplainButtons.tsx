import { Lightbulb, ShieldQuestion } from 'lucide-react';
import { useAi } from '../../api/ai.ts';
import { Button } from '../../design/Button.tsx';
import type { ToolProps } from '../../plugins/types.ts';
import { usePlace } from '../../state/place.ts';
import { openExplain, useMode } from './explain.ts';

const modes = [
  { mode: 'explain', label: 'Explain', icon: Lightbulb },
  { mode: 'challenge', label: 'Challenge', icon: ShieldQuestion },
] as const;

/** Always in sight above the tabs, so help is one click away. */
export function ExplainButtons({ target, workspace }: ToolProps) {
  const { ready, model } = useAi();
  const isOpen = usePlace((place) => place.tool === 'explain');
  const chosen = useMode((state) => state.mode);
  if (target.kind !== 'box') return null;
  const about = { boxId: target.box.id, reviewId: workspace.review?.state.review.id, model };
  return modes.map(({ mode, label, icon }) => (
    <Button
      key={mode}
      icon={icon}
      aria-pressed={isOpen && chosen === mode}
      onClick={() => openExplain({ ...about, mode }, ready)}
      className="aria-pressed:border-accent aria-pressed:text-accent"
    >
      {label}
    </Button>
  ));
}
