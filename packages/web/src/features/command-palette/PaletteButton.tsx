import { Search } from 'lucide-react';
import { Button } from '../../design/Button.tsx';
import { setPalette } from './store.ts';

export function PaletteButton() {
  return (
    <Button icon={Search} onClick={() => setPalette(true)} className="text-faint">
      <span className="hidden lg:inline">Search or run</span>
      <kbd className="font-sans text-xs text-faint">Ctrl K</kbd>
    </Button>
  );
}
