import { expect, it } from 'vitest';
import { cleanPath, shortPath } from './paths.ts';

it('takes a path the way people paste it', () => {
  expect(cleanPath(' "C:\\Work\\my shop" \n')).toBe('C:\\Work\\my shop');
  expect(cleanPath("/home/me/it's")).toBe("/home/me/it's");
  expect(cleanPath('  ')).toBe('');
});

it('shortens a long path from the front', () => {
  expect(shortPath('C:\\Work\\shop')).toBe('C:\\Work\\shop');
  expect(shortPath('C:\\Users\\someone\\Desktop\\Company\\shop', 24)).toBe(
    '…\\Desktop\\Company\\shop',
  );
  expect(shortPath('/home/someone/work/shop', 12)).toBe('…/work/shop');
  expect(shortPath('/home/a-very-long-folder-name', 12)).toBe('…/a-very-long-folder-name');
});
