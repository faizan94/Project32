import { PRODUCT } from '@p32/core';
import { describe, expect, it } from 'vitest';
import type { Action } from '../../plugins/types.ts';
import { isGreeting, matchAnswer, matchLocal, nameAsOneWord } from './match.ts';

const action = (id: string, title: string, more: Partial<Action> = {}): Action => ({
  id,
  title,
  group: '',
  run: () => undefined,
  ...more,
});
const box = (id: string, title: string): Action => action(`go-${id}`, title, { boxId: id });
const actions = [
  action('floor-code', 'Show code floor', { phrases: ['Code floor'] }),
  action('zoom-out', 'Zoom out'),
  action('next-file', 'Next file to settle', { phrases: ['next file'] }),
  action('show-changes', 'Show the changes'),
  action('ok', 'OK billing', { strict: true, phrases: ['mark this ok', 'mark it as ok'] }),
  action('concern', 'Concern about billing', {
    strict: true,
    phrases: ['add a concern', 'add a concern ...'],
  }),
  action('approve', 'Approve review', { strict: true, phrases: ['approve', 'approve review'] }),
  action('reject', 'Reject review', { strict: true, phrases: ['reject', 'reject this'] }),
  action('delete', 'Delete review Login', { notOnCall: true }),
  action('hang-up', 'End the talk', {
    phrases: [
      'stop talking',
      `stop talking to ${PRODUCT.name}`,
      `bye ${PRODUCT.name}`,
      'hang up',
      'end the call',
    ],
  }),
  box('name', PRODUCT.name),
  box('billing', 'billing'),
  box('usage', 'usage.ts'),
  box('userService', 'userService.ts'),
  box('a/index', 'index.ts'),
  box('b/index', 'index.ts'),
];
const idOf = (text: string) => matchLocal(text, actions)?.action.id ?? null;

describe('matchLocal', () => {
  it.each([
    ['Open billing.', 'go-billing'],
    ['go to the billing folder please', 'go-billing'],
    ['open usage', 'go-usage'],
    ['Show me user service', 'go-userService'],
    ['next file', 'next-file'],
    ['Show the changes', 'show-changes'],
    ['go to code floor', 'floor-code'],
    ['Mark this okay', 'ok'],
    ['zoom out', 'zoom-out'],
    ['Hang up!', 'hang-up'],
    ['End the talk.', 'hang-up'],
    ['please end talk', 'hang-up'],
    ['stop talking', 'hang-up'],
    [`Stop talking to ${PRODUCT.name}`, 'hang-up'],
    [`stop talking to ${nameAsOneWord}`, 'hang-up'],
    [`Bye, ${PRODUCT.name}!`, 'hang-up'],
    ['end the call', 'hang-up'],
    [`Hey ${PRODUCT.name}, open billing`, 'go-billing'],
    [`hey ${nameAsOneWord} next file`, 'next-file'],
    [`${PRODUCT.name}, mark this ok`, 'ok'],
    [`open ${PRODUCT.name}`, 'go-name'],
    ['Could you open billing?', 'go-billing'],
    ['Please mark it as OK.', 'ok'],
    ['Add a concern', 'concern'],
    ['Reject this', 'reject'],
  ])('%s', (text, id) => expect(idOf(text)).toBe(id));

  it('passes on what comes after a phrase, as it was said', () => {
    const match = matchLocal('Add a concern: Prices are in the wrong currency', actions);
    expect(match?.action.id).toBe('concern');
    expect(match?.said).toBe('Prices are in the wrong currency');
  });

  it.each([
    'open index',
    `Is ${PRODUCT.name} ok?`,
    `Hey ${PRODUCT.name}, is this ok?`,
    'how do I stop talking to people',
    'what does billing do',
    'is this okay',
    'do not mark this ok',
    'open',
    'show me the changes in billing',
    'delete review login',
    // About a verdict, but not giving one.
    'ok',
    'okay billing',
    'OK, billing',
    'Okay, now billing',
    'OK, and then billing',
    'Ok I want billing now',
    'Can I mark this OK?',
    'Mark this OK?',
    'Would you mark this as okay?',
    'Could you mark this ok',
    'I would mark this ok',
    'Can you mark it as ok for me',
    'Should I mark it as ok',
    'you want to mark this ok',
    "Don't mark this ok",
    'mark this ok later',
    'Is it ok to mark this ok',
    'concern',
    'My concern is gone',
    'A concern? No, it is fine',
    'Add a concern? No, it is fine',
    'Concern about billing',
    'Concern about the price is solved',
    'I have no concern',
    'Should I add a concern about the price',
    'Can I approve?',
    'Approve?',
    'Would you approve this',
    'I cannot approve this',
    'do not approve',
    'Why did you reject this',
    'I would not reject',
    'Can you reject this',
  ])('leaves "%s" to the AI', (text) => expect(idOf(text)).toBeNull());
});

describe('matchAnswer', () => {
  it.each([
    ['Yes, confirm.', 'yes'],
    ['confirm', 'almost'],
    ['yes confirm the price is wrong', null],
    ['No, cancel', 'no'],
    ['no billing', null],
    ['Stop it', 'no'],
  ])('%s', (text, answer) => expect(matchAnswer(text)).toBe(answer));
});

describe('isGreeting', () => {
  it.each([
    `Hey ${PRODUCT.name}`,
    `hey ${nameAsOneWord}!`,
    PRODUCT.name,
    `Talk to ${PRODUCT.name}`,
    `talk to ${nameAsOneWord}, please`,
    'start talking',
    'Start a call',
    `call ${PRODUCT.name}`,
  ])('%s', (text) => expect(isGreeting(text)).toBe(true));
  it.each([
    'hey',
    `what is ${PRODUCT.name}`,
    `hey ${PRODUCT.name}, open billing`,
    'who calls this',
  ])('not "%s"', (text) => expect(isGreeting(text)).toBe(false));
});
