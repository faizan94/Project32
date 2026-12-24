/** Plain character order. Does not depend on the computer's language settings. */
export const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
