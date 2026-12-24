import type { KeyboardEvent } from 'react';

/** Where a key leads in a row of choices. It goes round at the ends. null for other keys. */
export function nextIndex(key: string, current: number, count: number): number | null {
  if (count === 0) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === 'ArrowRight' || key === 'ArrowDown') return (current + 1) % count;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (current - 1 + count) % count;
  return null;
}

/**
 * For the element around radio buttons or tabs: arrow keys, Home and End pick another one.
 * Only the chosen one is a tab stop, so set tabIndex with rovingTab.
 */
export function onRovingKey(event: KeyboardEvent<HTMLElement>): void {
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role=radio], [role=tab]')];
  const current = items.findIndex((item) => item === document.activeElement);
  const item = items[nextIndex(event.key, current, items.length) ?? -1];
  if (!item) return;
  event.preventDefault();
  item.focus();
  item.click();
}

export const rovingTab = (chosen: boolean): number => (chosen ? 0 : -1);
