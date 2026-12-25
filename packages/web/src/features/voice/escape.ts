import { hangUp, useCall } from './store.ts';

/**
 * Escape closes the answer first, then leaves the box to type in. Only the next one belongs to
 * the page. Returns a function that stops it.
 *
 * Start it with the page: listeners on the window run in the order they were added, and this one
 * has to come before those of a screen. A menu takes its own Escape before it gets here.
 */
export function closeWithEscape(): () => void {
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.isComposing) return;
    const at = event.target instanceof HTMLElement ? event.target : null;
    const inTalk = Boolean(at?.closest('[data-talk]'));
    const { on } = useCall.getState();
    // A dialog in front closes first, except when the person is in the talk.
    if (!inTalk && (!on || document.querySelector('dialog[open]'))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (on) hangUp();
    else at?.blur();
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}
