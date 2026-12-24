import { LoaderCircle, Sparkles } from 'lucide-react';
import { cancelAiTask, useAi, useAiTask } from '../../api/ai.ts';
import { Button } from '../../design/Button.tsx';
import { useWorkspace } from '../../state/workspace.ts';
import type { FloorView } from './codeFloor.ts';
import { describeBoxes, describeKey, groupsToDescribe, isUndescribed } from './describe.ts';

/** Offers one line per box while some boxes say nothing. On a narrow map it is only an icon. */
export function DescribeButton({ id, view }: { id: string; view: FloorView }) {
  const { overlay } = useWorkspace();
  const { ready, model } = useAi();
  const { running } = useAiTask(describeKey(id));
  if (running)
    return (
      <div className="flex items-center gap-2 rounded-control border border-edge bg-surface pl-2.5 text-soft">
        <LoaderCircle size={14} className="animate-spin" aria-hidden />
        <span role="status" className="sr-only @3xl:not-sr-only">
          Describing the boxes
        </span>
        <Button variant="ghost" onClick={() => cancelAiTask(describeKey(id))}>
          Stop
        </Button>
      </div>
    );
  if (!ready || !isUndescribed(view, overlay.aiSummaries) || groupsToDescribe(view).length === 0)
    return null;
  return (
    <Button
      variant="ghost"
      icon={Sparkles}
      aria-label="Describe these boxes"
      title="Describe these boxes. The AI writes one line on each box. You can change every line."
      className="bg-surface/80"
      onClick={() => void describeBoxes(id, view, model)}
    >
      <span className="hidden @3xl:inline">Describe these boxes</span>
    </Button>
  );
}
