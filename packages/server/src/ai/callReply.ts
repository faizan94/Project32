export interface CallAction {
  commandId: string;
  boxId: string;
}

/**
 * Reads a call answer as it arrives. Spoken words are passed on at once.
 * Lines that start with "@" are not spoken: "@do <command id>" and "@open <box id>"
 * say what the screen should do.
 */
export function createCallReader(onText: (text: string) => void) {
  const action: CallAction = { commandId: '', boxId: '' };
  let line = '';
  let kind: 'unknown' | 'words' | 'action' = 'unknown';

  function feed(part: string): void {
    if (!part) return;
    line += part;
    if (kind === 'words') return onText(part);
    if (kind === 'action') return;
    const start = line.trimStart();
    if (!start) return; // only spaces so far, too early to tell
    kind = start.startsWith('@') ? 'action' : 'words';
    if (kind === 'words') onText(line);
  }

  function endLine(): void {
    if (kind === 'words') onText('\n');
    if (kind === 'action') {
      const found = /^@(do|open)\s+(\S.*)$/.exec(line.trim());
      if (found?.[1] === 'do') action.commandId = found[2]?.trim() ?? '';
      if (found?.[1] === 'open') action.boxId = found[2]?.trim() ?? '';
    }
    line = '';
    kind = 'unknown';
  }

  return {
    push(piece: string): void {
      const parts = piece.split('\n');
      parts.forEach((part, index) => {
        feed(part);
        if (index < parts.length - 1) endLine();
      });
    },
    /** Call when the answer is complete. Gives what the screen should do. */
    end(): CallAction {
      endLine();
      return action;
    },
  };
}
