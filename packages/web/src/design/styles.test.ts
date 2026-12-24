import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');

it('never starts a part of the page invisible, because a hidden window stops the animation', () => {
  for (const name of ['appear', 'slide-in']) {
    const frames = css.slice(css.indexOf(`@keyframes ${name} {`)).split('@keyframes')[1];
    expect(Number(/opacity: ([\d.]+)/.exec(frames ?? '')?.[1]), name).toBeGreaterThan(0);
  }
});
