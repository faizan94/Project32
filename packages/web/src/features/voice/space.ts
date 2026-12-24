export interface Talk {
  hold: () => void;
  release: () => void;
}

const TEXT_FIELDS = 'input, textarea, select, [contenteditable]';
/** Parts that a short press of Space must still press. */
const PRESSED = 'button, a, summary, [tabindex]';
/** A press on such a part becomes talking after this long. */
export const HOLD_AFTER = 250;

/** Before the page gets the key, so a focused button is not pressed too. */
const FIRST = { capture: true };

/**
 * Holding Space works like the button to talk, except in a text field. On a focused button or
 * box a short press still presses it. Returns a function that stops it.
 */
export function holdWithSpace(talk: Talk): () => void {
  let isDown = false;
  let isTalking = false;
  let waiting: { timer: ReturnType<typeof setTimeout>; press: () => void } | null = null;
  const use = (event: KeyboardEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const start = () => {
    waiting = null;
    isTalking = true;
    talk.hold();
  };
  const onDown = (event: KeyboardEvent) => {
    if (event.code !== 'Space') return;
    if (isDown) return use(event);
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(TEXT_FIELDS)) return;
    use(event);
    isDown = true;
    const pressed = target?.closest<HTMLElement>(PRESSED);
    if (pressed) waiting = { timer: setTimeout(start, HOLD_AFTER), press: () => pressed.click() };
    else start();
  };
  const release = (isShort: boolean) => {
    isDown = false;
    if (waiting) {
      clearTimeout(waiting.timer);
      const { press } = waiting;
      waiting = null;
      if (isShort) press();
    }
    if (isTalking) talk.release();
    isTalking = false;
  };
  const onUp = (event: KeyboardEvent) => {
    if (event.code !== 'Space' || !isDown) return;
    use(event);
    release(true);
  };
  // The key can go up in another window.
  const onBlur = () => release(false);
  window.addEventListener('keydown', onDown, FIRST);
  window.addEventListener('keyup', onUp, FIRST);
  window.addEventListener('blur', onBlur);
  return () => {
    onBlur();
    window.removeEventListener('keydown', onDown, FIRST);
    window.removeEventListener('keyup', onUp, FIRST);
    window.removeEventListener('blur', onBlur);
  };
}
