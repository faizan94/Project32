/** Short words and list numbers that end in a dot without ending the sentence. */
const SHORT = /(?:^|[\s(])(?:e\.g|i\.e|etc|vs|mr|mrs|dr|approx)\.$|^\s*\d+\.$/i;

/**
 * Cuts text that arrives in pieces into sentences, so each one can be spoken as soon as it is
 * whole. A dot only counts when a space follows, so 'app.ts' and '1.5' stay in one piece.
 */
export function createSentences(onSentence: (sentence: string) => void): {
  push: (text: string) => void;
  /** The text is complete. Gives what is left. */
  end: () => void;
} {
  let rest = '';
  const give = (text: string) => {
    const sentence = text.trim();
    if (sentence) onSentence(sentence);
  };
  return {
    push: (text) => {
      rest += text;
      let start = 0;
      for (const { 0: mark, index } of rest.matchAll(/[.!?]+["')\]]*(?=\s)|\n/g)) {
        const end = index + mark.length;
        if (SHORT.test(rest.slice(start, end))) continue;
        give(rest.slice(start, end));
        start = end;
      }
      rest = rest.slice(start);
    },
    end: () => {
      give(rest);
      rest = '';
    },
  };
}
