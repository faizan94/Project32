import type { Floor } from '@p32/core';

export const floors: { value: Floor; label: string; title: string }[] = [
  { value: 'business', label: 'Business', title: 'Show the parts of the product' },
  {
    value: 'architecture',
    label: 'Architecture',
    title: 'Show the folders',
  },
  { value: 'code', label: 'Code', title: 'Show the files' },
];
