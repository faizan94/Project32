import { toneText } from '../../design/tone.ts';
import type { Fact } from './words.ts';

/** What is known about a point, as plain words in one line. A guess of the AI says that it is one. */
export const Facts = ({ facts }: { facts: Fact[] }) => (
  <span className="text-xs text-soft">
    {facts.map(({ text, tone, guess }, i) => (
      <span key={text}>
        {i > 0 && ' · '}
        <span className={tone && `font-medium ${toneText[tone]}`}>{text}</span>
        {guess && ' (AI guess)'}
      </span>
    ))}
  </span>
);
