/** Keys a focused box on the map reacts to. A button inside a box keeps these for itself. */
export const isBoxKey = (key: string): boolean =>
  key === 'Enter' || key === ' ' || key.startsWith('Arrow');
