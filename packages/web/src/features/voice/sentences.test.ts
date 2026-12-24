import { expect, it } from 'vitest';
import { createSentences } from './sentences.ts';

function cut(...pieces: string[]): string[] {
  const found: string[] = [];
  const sentences = createSentences((sentence) => found.push(sentence));
  pieces.forEach(sentences.push);
  sentences.end();
  return found;
}

it('gives a sentence as soon as the next word starts, not at the end', () => {
  const found: string[] = [];
  const { push } = createSentences((sentence) => found.push(sentence));
  push('It checks');
  push(' the price.');
  expect(found).toEqual([]);
  push(' Then');
  expect(found).toEqual(['It checks the price.']);
});

it('finds the same sentences wherever the text is cut', () => {
  const text = 'Is it safe? Yes! It reads app.ts, about 1.5 times. See e.g. the tax part.\nDone';
  const whole = [
    'Is it safe?',
    'Yes!',
    'It reads app.ts, about 1.5 times.',
    'See e.g. the tax part.',
    'Done',
  ];
  expect(cut(text)).toEqual(whole);
  expect(cut(...text)).toEqual(whole);
  expect(cut(text.slice(0, 31), text.slice(31))).toEqual(whole);
});

it('keeps the number of a list with its text', () => {
  expect(cut('1. Open tax.\n2. Check it.')).toEqual(['1. Open tax.', '2. Check it.']);
});

it('gives nothing for empty text', () => {
  expect(cut('', ' \n ')).toEqual([]);
});

it('never cuts inside a sentence', () => {
  const text = 'It is new; it checks the role, then the price: both have tests.';
  expect(cut(...text)).toEqual([text]);
});
