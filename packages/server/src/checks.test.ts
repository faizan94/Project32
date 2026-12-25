import { describe, expect, it } from 'vitest';
import { checkNames, goneChecks } from './checks.ts';

describe('checkNames', () => {
  it('reads the names as they are written, in the common ways to write a check', () => {
    const text = [
      "it('a patient cannot read the record of another patient', () => {});",
      'test("it\'s refused", async () => {});',
      'it.skip(`counts ${n}`, () => {});',
      'def test_refund_is_capped(self):',
      'func TestBooking(t *testing.T) {',
      'const split = \'edit("x")\';',
    ].join('\n');
    expect(checkNames(text)).toEqual([
      'a patient cannot read the record of another patient',
      "it's refused",
      'counts ${n}',
      'test refund is capped',
      'TestBooking',
    ]);
  });

  it('gives nothing for a file without checks', () => {
    expect(checkNames('export const a = 1;\n')).toEqual([]);
  });
});

describe('goneChecks', () => {
  it('names what was taken out, and not what stayed or came new', () => {
    const before = "it('one', f);\nit('two', f);";
    const after = "it('two', f);\nit('three', f);";
    expect(goneChecks(before, after)).toEqual(['one']);
    expect(goneChecks(before, '')).toEqual(['one', 'two']);
  });
});
