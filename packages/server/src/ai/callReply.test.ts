import { describe, expect, it } from 'vitest';
import { createCallReader } from './callReply.ts';

function read(pieces: string[]) {
  let said = '';
  const reader = createCallReader((text) => (said += text));
  pieces.forEach((piece) => reader.push(piece));
  return { action: reader.end(), said };
}

describe('createCallReader', () => {
  it('passes words on as they arrive and keeps action lines silent', () => {
    const answer =
      'The refund check is open to all.\nOpening auth.\n@open group:src/auth\n@do review.next';
    const whole = read([answer]);
    expect(whole.said).toBe('The refund check is open to all.\nOpening auth.\n');
    expect(whole.action).toEqual({ commandId: 'review.next', boxId: 'group:src/auth' });
    // Cut anywhere, the result is the same.
    for (let size = 1; size < 9; size += 1) {
      const pieces = answer.match(new RegExp(`[\\s\\S]{1,${size}}`, 'g')) ?? [];
      expect(read(pieces)).toEqual(whole);
    }
  });

  it('speaks the first words before the line is complete', () => {
    const said: string[] = [];
    const reader = createCallReader((text) => said.push(text));
    reader.push('Not ');
    reader.push('safe');
    expect(said.join('')).toBe('Not safe');
    expect(reader.end()).toEqual({ commandId: '', boxId: '' });
  });

  it('ignores action lines it does not know and an @ inside a sentence', () => {
    const { action, said } = read(['Mail me @ home.\n@delete everything\n@do\n']);
    expect(said).toBe('Mail me @ home.\n');
    expect(action).toEqual({ commandId: '', boxId: '' });
  });
});
