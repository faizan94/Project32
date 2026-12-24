import { fileId, type Gap, type MapDoc } from './map.ts';
import { counted } from './words.ts';

/** Files that import this one. null when the reader cannot know: not a file it can parse. */
export function importersOf(map: MapDoc, path: string): string[] | null {
  const box = map.boxes.find((item) => item.id === fileId(path));
  if (!box?.symbols) return null;
  const from = map.lines
    .filter((line) => line.kind === 'import' && line.to === box.id)
    .map((line) => line.from.slice(fileId('').length));
  return [...new Set(from)].sort();
}

/** "12 Go files and 1 Vue file were not read. 1 file could not be parsed." '' when all was read. */
export function gapWords(map: MapDoc): string {
  const gaps = map.gaps ?? [];
  const files = (reason: Gap['reason']): number =>
    new Set(gaps.filter((gap) => gap.reason === reason).map((gap) => gap.path)).size;

  const languages = new Map<string, number>();
  for (const { reason, detail = 'other' } of gaps)
    if (reason === 'language') languages.set(detail, (languages.get(detail) ?? 0) + 1);
  const unread = [...languages]
    .sort(([a, n], [b, m]) => m - n || (a < b ? -1 : 1))
    .map(([name, n]) => counted(n, `${name} file`));

  const out: string[] = [];
  if (unread.length > 0) {
    const last = unread.pop();
    const list = unread.length > 0 ? `${unread.join(', ')} and ${last}` : last;
    out.push(`${list} ${list?.startsWith('1 ') && unread.length === 0 ? 'was' : 'were'} not read.`);
  }
  if (files('unreadable')) out.push(`${counted(files('unreadable'), 'file')} could not be opened.`);
  if (files('parse')) out.push(`${counted(files('parse'), 'file')} could not be parsed.`);
  const imports = gaps.filter((gap) => gap.reason === 'unresolved').length;
  if (imports) out.push(`${counted(imports, 'import')} could not be followed.`);
  return out.join(' ');
}
