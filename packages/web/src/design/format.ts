/** 950 -> "950", 3400 -> "3.4k". */
export function shortNumber(value: number): string {
  if (value < 1000) return String(value);
  const thousands = value / 1000;
  return `${thousands < 10 ? thousands.toFixed(1).replace('.0', '') : Math.round(thousands)}k`;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${shortNumber(count)} ${count === 1 ? one : many}`;
}

export function dateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function day(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(undefined, { dateStyle: 'medium' });
}

const UNITS = [
  ['year', 365 * 24 * 60],
  ['month', 30 * 24 * 60],
  ['day', 24 * 60],
  ['hour', 60],
  ['minute', 1],
] as const;
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

/** '3 days ago'. A clock that runs behind gives 'just now', never a time to come. */
export function ago(iso: string, now = Date.now()): string {
  const minutes = (now - new Date(iso).getTime()) / 60_000;
  if (Number.isNaN(minutes)) return iso;
  const [unit, length] = UNITS.find(([, size]) => minutes >= size) ?? [];
  return unit ? relative.format(-Math.floor(minutes / length), unit) : 'just now';
}

/** Shortens a commit hash inside a text. Names such as WORKTREE stay as they are. */
export function shortSha(text: string): string {
  return text.replace(/\b([0-9a-f]{8})[0-9a-f]{4,}\b/, '$1');
}

export function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}
