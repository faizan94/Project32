import { expect, it } from 'vitest';
import { spokenText } from './spokenText.ts';

it.each([
  // Code
  ['Open src/auth/roles.ts.', 'Open roles dot ts in auth.'],
  ['`packages/web/src/features/voice` changed', 'voice in features changed'],
  ['See C:\\work\\shop\\tax.ts', 'See tax dot ts in shop'],
  ['roles.test.ts and .env', 'roles dot test dot ts and dot env'],
  ['`canRefund()` is new', 'can refund is new'],
  ['UserStore calls parseURL', 'user store calls parse URL'],
  ['MAX_SIZE and file_name', 'MAX SIZE and file name'],
  ['if a !== b && c >= 3', 'if a is not b and c at least 3'],
  ['string -> number', 'string to number'],
  // Numbers and ids
  ['It has +12 -3.', 'It has 12 lines added, 3 lines removed.'],
  ['roles.ts (+1/-0)', 'roles dot ts (1 line added, 0 lines removed)'],
  ['PR #12 is ~5 days old', 'PR number 12 is about 5 days old'],
  ['Lines 10-20 on 2026-12-24', 'Lines 10 to 20 on 2026-12-24'],
  ['Commit 2c684cc99efcf9ee507c2732d288c348f0bf82fc is old', 'Commit is old'],
  ['Fixed in commit (eb3b740).', 'Fixed in commit.'],
  ['See https://example.com/a?b=1.', 'See a link.'],
  ['See [the docs](https://example.com).', 'See the docs.'],
  // Markdown and emoji
  ['## Risk\n- **Tax** is *not* checked', 'Risk Tax is not checked'],
  ['> 1. _Open_ it', '1. Open it'],
  ['Done ✅ 👍🏽 🇩🇪', 'Done'],
  // Stays as it is
  ['Use this and/or that, e.g. 1/2 or 1.5 times.', 'Use this and or that, e.g. 1/2 or 1.5 times.'],
  ["It's a well-known price: 3,400 euro (50%).", "It's a well-known price: 3,400 euro (50%)."],
  ['The facade is 1234567 wide', 'The facade is 1234567 wide'],
])('%s', (text, spoken) => {
  expect(spokenText(text)).toBe(spoken);
});

it.each(['', '**', '👍', '```ts', '---', 'eb3b740'])('has nothing to say for "%s"', (text) => {
  expect(spokenText(text)).toBe('');
});
