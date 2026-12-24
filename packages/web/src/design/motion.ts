/** Milliseconds in a CSS time, such as '220ms' or '.22s'. */
export const parseDuration = (text: string): number =>
  parseFloat(text) * (/\dms$/.test(text.trim()) ? 1 : 1000) || 0;

/** How long a soft move takes, from the design tokens. 0 when the person wants less motion. */
export const softMotion = (): number =>
  parseDuration(getComputedStyle(document.documentElement).getPropertyValue('--motion-soft'));
