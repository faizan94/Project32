import { Notice } from './States.tsx';

/** Says why the AI cannot be used. Commands between backticks are shown as code. */
export function AiOff({ reason }: { reason: string }) {
  return (
    <Notice tone="changed">
      {reason.split('`').map((part, i) =>
        i % 2 === 1 ? (
          <code key={i} className="rounded-small bg-changed/15 px-1 font-mono text-xs">
            {part}
          </code>
        ) : (
          part
        ),
      )}
    </Notice>
  );
}
