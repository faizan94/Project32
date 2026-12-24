import { Copy } from 'lucide-react';
import { IconButton } from '../../design/Button.tsx';
import { copyText } from '../../design/share.ts';

/** Where the readable copy of the review is on disk. */
export function RecordPath({ path }: { path: string }) {
  return (
    <div className="flex items-center gap-1 text-xs text-faint">
      <span className="min-w-0 flex-1 truncate" title={path}>
        Saved as <span className="font-mono text-soft">{path}</span>
      </span>
      <IconButton icon={Copy} label="Copy path" onClick={() => void copyText(path)} />
    </div>
  );
}
