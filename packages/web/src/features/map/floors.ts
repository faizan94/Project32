import type { Floor } from '@p32/core';

export const floors: { value: Floor; label: string; hint: string }[] = [
  { value: 'business', label: 'Business', hint: 'What we want and why' },
  { value: 'architecture', label: 'Architecture', hint: 'Which parts exist and how they connect' },
  { value: 'code', label: 'Code', hint: 'The files themselves' },
];
