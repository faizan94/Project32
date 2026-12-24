import { expect, it } from 'vitest';
import { ask, cancelAnswer, openQuestion, typeAnswer } from './ask.tsx';

it('keeps an open question and its text when another one comes', async () => {
  const first = ask({ title: 'First?', confirm: 'Yes', input: { label: 'Why' } });
  typeAnswer('half a sentence');
  expect(await ask({ title: 'Second?', confirm: 'Yes' })).toBeNull();
  expect(openQuestion()).toMatchObject({ title: 'First?', text: 'half a sentence' });
  cancelAnswer();
  expect(await first).toBeNull();
});
