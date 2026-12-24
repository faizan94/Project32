import { fileId, type Gap, type MapDoc } from './map.ts';
import { counted, named } from './words.ts';

/** Files that import this one. null when the reader cannot know: not a file it can parse. */
export function importersOf(map: MapDoc, path: string): string[] | null {
  const box = map.boxes.find((item) => item.id === fileId(path));
  if (!box?.symbols) return null;
  const from = map.lines
    .filter((line) => line.kind === 'import' && line.to === box.id)
    .map((line) => line.from.slice(fileId('').length));
  return [...new Set(from)].sort();
}

/** "This file could not be parsed." '' when the reader read it. */
export function unreadWords(map: MapDoc, path: string): string {
  const gap = map.gaps?.find((item) => item.path === path && item.reason !== 'unresolved');
  if (!gap) return '';
  if (gap.reason === 'language') return `This file was not read: ${gap.detail ?? 'other'}.`;
  return `This file could not be ${gap.reason === 'parse' ? 'parsed' : 'opened'}.`;
}

/** "2 Go files were not read: a.go, b.go. 1 file could not be parsed: c.ts." '' when all was read. */
export function gapWords(map: MapDoc): string {
  const gaps = map.gaps ?? [];
  const paths = (reason: Gap['reason']): string[] => [
    ...new Set(gaps.filter((gap) => gap.reason === reason).map((gap) => gap.path)),
  ];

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
    const were = list?.startsWith('1 ') && unread.length === 0 ? 'was' : 'were';
    out.push(`${list} ${were} not read: ${named(paths('language'))}.`);
  }
  const [closed, broken] = [paths('unreadable'), paths('parse')];
  if (closed.length > 0)
    out.push(`${counted(closed.length, 'file')} could not be opened: ${named(closed)}.`);
  if (broken.length > 0)
    out.push(`${counted(broken.length, 'file')} could not be parsed: ${named(broken)}.`);
  const imports = gaps.filter((gap) => gap.reason === 'unresolved').length;
  if (imports > 0)
    out.push(
      `${counted(imports, 'import')} could not be followed, in ${named(paths('unresolved'))}.`,
    );
  return out.join(' ');
}
