/**
 * Tells whether the person types in the call. It stays true while a dialog has the focus, and
 * ends when they go to another part of the page. Returns a function that stops it.
 */
export function watchTyping(onChange: (typing: boolean) => void): () => void {
  const look = ({ target }: Event) => {
    if (!(target instanceof Element)) return;
    if (target.closest('[data-call-input]')) onChange(true);
    else if (!target.closest('dialog')) onChange(false);
  };
  window.addEventListener('focusin', look);
  window.addEventListener('pointerdown', look);
  return () => {
    window.removeEventListener('focusin', look);
    window.removeEventListener('pointerdown', look);
  };
}
