import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { keepRequest, keptRequest } from './requestText.ts';

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  });
});
afterEach(() => void vi.unstubAllGlobals());

it('keeps the text of each project apart, until it is used', () => {
  keepRequest('C:/shop', 'Charge for use.');
  keepRequest('C:/clinic', 'Book online.');
  keepRequest('C:/shop', '');
  expect(keptRequest('C:/shop')).toBe('');
  expect(keptRequest('C:/clinic')).toBe('Book online.');
});

it('lets the person type when the browser keeps nothing', () => {
  vi.stubGlobal('localStorage', {
    setItem: () => {
      throw new Error('Blocked');
    },
  });
  expect(() => keepRequest('C:/shop', 'Charge for use.')).not.toThrow();
  expect(keptRequest('C:/shop')).toBe('');
});
