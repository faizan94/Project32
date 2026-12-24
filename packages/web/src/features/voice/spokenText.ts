/** 'canRefund' and 'can_refund' are 'can refund'. */
const nameWords = (name: string): string =>
  name
    .replace(/[a-z][\w$]*[A-Z][\w$]*|[A-Z][a-z][\w$]*[A-Z][\w$]*/g, (word) =>
      word
        .replace(/([a-z\d])([A-Z])/g, '$1 $2')
        .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
        .split(' ')
        // Only the first letters of words. 'URL' stays as it is.
        .map((part) => (/^[A-Z][a-z]/.test(part) ? part.toLowerCase() : part))
        .join(' '),
    )
    .replace(/(?<=\w)_+(?=\w)/g, ' ')
    .replace(/(?<=\w)\.(?=[a-z_]\w)/gi, ' dot ')
    .replace(/(?<![\w.])\.(?=[a-z]\w)/gi, 'dot ');

/** 'src/auth/roles.ts' is 'roles dot ts in auth'. */
function pathWords(path: string): string {
  const parts = path.split(/[\\/]/).filter((part) => /\w/.test(part));
  const last = parts.at(-1) ?? '';
  const folder = parts.at(-2);
  // 'and/or' is no path.
  if (!folder || (parts.length < 3 && !/\w\.\w/.test(last))) return parts.map(nameWords).join(' ');
  return `${nameWords(last)} in ${nameWords(folder)}`;
}

const count = (n: string, word: string): string => `${n} ${n === '1' ? 'line' : 'lines'} ${word}`;

/** The order counts: ids and links go before the parts they are made of. */
const RULES: [RegExp, string | ((match: string, ...groups: string[]) => string)][] = [
  [/!?\[([^\]]*)\]\([^)]*\)/g, '$1'],
  [/\b(?:https?:\/\/|www\.)[^\s)>\]]*[^\s)>\].,;:!?]/gi, 'a link'],
  [/\p{Regional_Indicator}|\p{Extended_Pictographic}|\p{Emoji_Modifier}|\uFE0F|\u200D/gu, ''],
  // Ids: of a review, of anything, of a commit.
  [/\br-\d{14}-[0-9a-f]{4}\b/g, ''],
  [/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, ''],
  [/\b(?=[a-f]*\d)(?=\d*[a-f])[0-9a-f]{7,64}\b/g, ''],
  // Signs of markdown at the start of a line.
  [/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ x]\]\s+)?)+/gm, ''],
  [/^\s*(?:```.*|[-*_]{3,})\s*$/gm, ''],
  [/[*`~]{2,}|`/g, ''],
  [/(?<![\w*])\*(?=\S)|(?<=\S)\*(?![\w*])/g, ''],
  [/(?<!\w)_+(?=\w)|(?<=\w)_+(?!\w)/g, ''],
  [
    /(?<![\w+])\+(\d+)[\s,/]*[-\u2212](\d+)\b/g,
    (_, added, removed) => `${count(added, 'added')}, ${count(removed, 'removed')}`,
  ],
  [/(?<=\w)\(\)/g, ''],
  [
    /(?:[a-z]:)?(?:\.{0,2}[\\/])?(?:@?[\w.-]+[\\/])+[\w.-]*\w/gi,
    (path) => (/[a-z]{2}/i.test(path) ? pathWords(path) : path),
  ],
  [/[@\w$.-]*[a-z_][\w$.-]*/gi, (word) => nameWords(word.replace(/^@/, ''))],
  [/#(?=\d)/g, 'number '],
  [/\s*(?:=>|->|\u2192)\s*/g, ' to '],
  [/\s*(?:!==?|\u2260)\s*/g, ' is not '],
  [/\s*(?:>=|\u2265)\s*/g, ' at least '],
  [/\s*(?:<=|\u2264)\s*/g, ' at most '],
  [/\s*={1,3}\s*/g, ' equals '],
  [/\s+>\s+/g, ' more than '],
  [/\s+<\s+/g, ' less than '],
  [/\s*&{1,2}\s*/g, ' and '],
  [/\s*\|\|\s*/g, ' or '],
  [/~(?=\d)/g, 'about '],
  [/(?<=\d)\s*[\u00D7]\s*(?=\d)/g, ' times '],
  // A range, but not a date.
  [/(?<![\d-])(\d+)\s*[-\u2013]\s*(\d+)(?![\d-])/g, '$1 to $2'],
  [/\s+[-\u2013\u2014]\s+|\u2014/g, ', '],
  // What is left of something that was skipped.
  [/\(\s*\)|[|<>{}[\]\\^#*]/g, ' '],
  [/\s+/g, ' '],
  [/\s+(?=[.,;:!?)])/g, ''],
];

/** The text as a person would say it. '' when there is nothing to say. */
export function spokenText(text: string): string {
  let spoken = text;
  for (const [pattern, by] of RULES)
    spoken = typeof by === 'string' ? spoken.replace(pattern, by) : spoken.replace(pattern, by);
  return /[\p{L}\p{N}]/u.test(spoken) ? spoken.trim() : '';
}
