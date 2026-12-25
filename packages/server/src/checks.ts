/**
 * The names of the checks in a test file, as written there. Plain patterns for the common ways to
 * write one, so a name can be missed. A name is never made up.
 */
export function checkNames(text: string): string[] {
  const found = [
    // it('...'), test("..."), it.skip(`...`), also in Ruby: it "..." do
    ...text.matchAll(/\b(?:it|test)(?:\.\w+)*\s*\(?\s*(['"`])((?:\\.|(?!\1)[^\\\n])+)\1/g),
  ].map((match) => match[2] ?? '');
  const named = [
    // def test_x (Python), func TestX (Go), fn test_x (Rust)
    ...text.matchAll(/^\s*(?:async\s+)?(?:def|func|fn)\s+(test\w+|Test\w+)/gm),
  ].map((match) => (match[1] ?? '').replace(/_/g, ' '));
  return [...new Set([...found, ...named].map((name) => name.trim()).filter(Boolean))];
}

/** The checks that were in the old text and are not in the new one. */
export function goneChecks(before: string, after: string): string[] {
  const still = new Set(checkNames(after));
  return checkNames(before).filter((name) => !still.has(name));
}
