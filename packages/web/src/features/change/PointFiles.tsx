import type { PointFile } from '@p32/core';
import { plural } from '../../design/format.ts';
import { statusLabel, statusTone, toneText } from '../../design/tone.ts';

const statusOf = {
  added: 'added',
  modified: 'changed',
  removed: 'removed',
  renamed: 'moved',
} as const;

/** What the reader knows about who uses a file. It never says more than that. */
export function importWords({ status, importedBy }: PointFile): string {
  if (status === 'removed') return '';
  if (!importedBy) return 'Who imports it is not known';
  if (importedBy.length === 0) return 'No file imports it';
  return `${plural(importedBy.length, 'file imports', 'files import')} it`;
}

export const PointFiles = ({ files, gaps }: { files: PointFile[]; gaps: string }) => (
  <div className="space-y-1.5">
    <ul className="space-y-1">
      {files.map((file) => {
        const status = statusOf[file.status];
        return (
          <li key={file.path} className="flex flex-wrap items-baseline gap-x-2">
            <span className="min-w-0 [overflow-wrap:anywhere]">{file.path}</span>
            <span className={`text-xs ${toneText[statusTone[status]]}`}>{statusLabel[status]}</span>
            <span className="text-xs text-soft" title={file.importedBy?.join('\n')}>
              {importWords(file)}
            </span>
          </li>
        );
      })}
    </ul>
    {gaps && <p className="text-xs text-faint">{gaps}</p>}
  </div>
);
