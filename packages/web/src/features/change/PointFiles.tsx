import type { PointFile } from '@p32/core';
import { plural } from '../../design/format.ts';
import { fileStatus, statusLabel, statusTone, toneText } from '../../design/tone.ts';

/** What the reader knows about who uses a file, or why it knows nothing. */
export function importWords({ status, importedBy, unread }: PointFile): string {
  if (unread) return unread;
  if (status === 'removed') return '';
  if (!importedBy) return 'Who imports it is not known';
  if (importedBy.length === 0) return 'No file imports it';
  return `${plural(importedBy.length, 'file imports', 'files import')} it`;
}

export const PointFiles = ({ files, gaps }: { files: PointFile[]; gaps: string }) => (
  <div className="space-y-1.5">
    <ul className="space-y-1">
      {files.map((file) => {
        const status = fileStatus[file.status];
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
