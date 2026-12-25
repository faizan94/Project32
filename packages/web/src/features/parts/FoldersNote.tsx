import { Sparkles } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import { usePlace } from '../../state/place.ts';
import { useWorkspace } from '../../state/workspace.ts';
import { usePartsDialog } from './store.ts';

/** On the map until there are real parts. */
export function FoldersNote() {
  const { overlay, parts } = useWorkspace();
  const floor = usePlace((place) => place.floor);
  if (floor !== 'business' || overlay.parts.length > 0 || parts.length === 0) return null;
  return (
    <div
      data-over-map
      className="appear absolute top-3 left-3 z-10 flex items-center gap-3 rounded-control border border-edge bg-surface py-1.5 pr-1.5 pl-3 shadow-box"
    >
      <span>These are your folders.</span>
      <Button
        variant="primary"
        icon={Sparkles}
        onClick={() => usePartsDialog.setState({ open: 'draft' })}
      >
        Let the AI name the parts
      </Button>
    </div>
  );
}
