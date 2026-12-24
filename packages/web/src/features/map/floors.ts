import type { Floor } from '@p32/core';

export const floors: { value: Floor; label: string; hint: string }[] = [
  { value: 'business', label: 'Business', hint: 'What we want and why' },
  {
    value: 'architecture',
    label: 'Architecture',
    hint: 'The folders, and how they use each other',
  },
  { value: 'code', label: 'Code', hint: 'The files in this folder and its subfolders' },
];
