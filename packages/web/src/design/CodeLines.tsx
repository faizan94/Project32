import type { CodeToken } from '../adapters/highlighter.ts';

/** One line of code. Colors come from the highlighter as a light and dark pair. */
export function CodeText({ text, tokens }: { text: string; tokens?: CodeToken[] | undefined }) {
  if (!tokens) return <>{text}</>;
  return tokens.map((token, i) => (
    <span
      key={i}
      className="code-token"
      style={{ '--token-dark': token.dark, '--token-light': token.light }}
    >
      {token.text}
    </span>
  ));
}
