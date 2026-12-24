import { Sparkles } from 'lucide-react';

const label = 'Written by the AI. Not checked by a person yet.';

/** Marks text that came from the AI. */
export const AiMark = () => (
  <span role="img" aria-label={label} title={label} className="mr-1 inline-block align-[-1px]">
    <Sparkles size={11} className="text-accent" aria-hidden />
  </span>
);
