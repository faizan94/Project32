/** Windows copies a path with quotes around it. */
export const cleanPath = (text: string): string => text.trim().replace(/^(["'])(.*)\1$/, '$2');

/** Keeps the end of a long path, because that part tells folders apart. */
export function shortPath(path: string, limit = 40): string {
  if (path.length <= limit) return path;
  const separator = path.includes('\\') ? '\\' : '/';
  const parts = path.split(separator);
  let end = parts.pop() ?? '';
  for (const part of parts.toReversed()) {
    const longer = `${part}${separator}${end}`;
    if (longer.length + 2 > limit) break;
    end = longer;
  }
  return `…${separator}${end}`;
}
