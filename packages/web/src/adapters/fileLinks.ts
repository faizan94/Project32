/** The parts of a markdown tree used here. */
interface Node {
  type: string;
  value?: string;
  children?: Node[];
  data?: { hName: string; hProperties: Record<string, string> };
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Turns file names in a text into buttons with the path in data-file. A bare name such as
 * 'roles.ts' counts when only one file has it. A line number after it becomes part of the button.
 */
export function fileLinks(files: string[]): () => (tree: Node) => void {
  const byName = new Map(files.map((path) => [path, path]));
  for (const [name, same] of Map.groupBy(files, (path) => path.slice(path.lastIndexOf('/') + 1))) {
    if (same.length === 1 && same[0] !== undefined) byName.set(name, same[0]);
  }
  // Longest first, so a path wins over the name at its end.
  const names = [...byName.keys()].toSorted((a, b) => b.length - a.length).map(escaped);
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}_./-])(${names.join('|')})(?::\\d+(?:-\\d+)?)?(?![\\p{L}\\p{N}_/-]|\\.\\p{L})`,
    'gu',
  );

  const split = (node: Node): Node[] => {
    const text = node.value ?? '';
    const parts: Node[] = [];
    let end = 0;
    for (const found of text.matchAll(pattern)) {
      const path = byName.get(found[1] ?? '');
      if (path === undefined) continue;
      if (found.index > end) parts.push({ ...node, value: text.slice(end, found.index) });
      parts.push({
        type: 'fileLink',
        children: [{ type: 'text', value: found[0] }],
        data: { hName: 'button', hProperties: { type: 'button', dataFile: path } },
      });
      end = found.index + found[0].length;
    }
    if (end < text.length) parts.push({ ...node, value: text.slice(end) });
    return parts;
  };
  const walk = (node: Node): void => {
    node.children = node.children?.flatMap((child) => {
      if (child.type === 'text' || child.type === 'inlineCode') return split(child);
      // A link goes somewhere else already.
      if (child.type !== 'link') walk(child);
      return [child];
    });
  };
  return () => (files.length > 0 ? walk : () => undefined);
}
