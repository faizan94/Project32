import type { Call } from './call.ts';

const TEXT_FIELDS = 'input, textarea, select, [contenteditable]';

/** Before the page gets the key, so a focused button is not pressed too. */
const FIRST = { capture: true };

/** Space works like the button to talk, except while typing. Returns a function that stops it. */
export function holdWithSpace(call: Pick<Call, 'hold' | 'release'>): () => void {
  let isDown = false;
  const use = (event: KeyboardEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const onDown = (event: KeyboardEvent) => {
    if (event.code !== 'Space') return;
    if (isDown) return use(event);
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.target instanceof Element && event.target.closest(TEXT_FIELDS)) return;
    use(event);
    isDown = true;
    call.hold();
  };
  const release = () => {
    if (!isDown) return;
    isDown = false;
    call.release();
  };
  const onUp = (event: KeyboardEvent) => {
    if (event.code !== 'Space' || !isDown) return;
    use(event);
    release();
  };
  window.addEventListener('keydown', onDown, FIRST);
  window.addEventListener('keyup', onUp, FIRST);
  // The key can go up in another window.
  window.addEventListener('blur', release);
  return () => {
    window.removeEventListener('keydown', onDown, FIRST);
    window.removeEventListener('keyup', onUp, FIRST);
    window.removeEventListener('blur', release);
  };
}
