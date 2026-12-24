import { expect, test } from 'vitest';
import { parseScript } from './parse.ts';

test('finds every way to import', () => {
  const { imports } = parseScript(
    'a.ts',
    `import a from './static';
     import type { B } from './type';
     import './side-effect';
     export { c } from './named';
     export * from './all';
     import d = require('./equals');
     const e = () => import('./dynamic');
     function f() { return require('./require'); }
     import(\`./\${name}\`); require(name); other('./no');
     // import './comment'
     const text = "import './text'";`,
  );
  expect(imports.sort()).toEqual([
    './all',
    './dynamic',
    './equals',
    './named',
    './require',
    './side-effect',
    './static',
    './type',
  ]);
});

const summary = (path: string, text: string) =>
  parseScript(path, text).symbols.map(
    ({ name, kind, line, endLine, exported }) =>
      `${exported ? 'export ' : ''}${kind} ${name} ${line}-${endLine}`,
  );

test('finds top level symbols', () => {
  const text = `// 🤨 é
export function one() {
  function inner() {}
}
class Two {}
export interface Three {}
type Four = string;
export enum Five { A }
export const six = 6;
const hidden = 7;
const eight = () => {};
const nine = 9;
export { nine as other, Two };
export const { ten, x: [eleven] } = y;
function over(a: string): void;
function over(a: number): void;
function over() {}
export abstract class Twelve {}
export default function () {}`;
  expect(summary('a.ts', text)).toEqual([
    'export function one 2-4',
    'export class Two 5-5',
    'export interface Three 6-6',
    'type Four 7-7',
    'export enum Five 8-8',
    'export const six 9-9',
    'function eight 11-11',
    'export const nine 12-12',
    'export const ten 14-14',
    'export const eleven 14-14',
    'function over 15-17',
    'export class Twelve 18-18',
    'export function default 19-19',
  ]);
});

test('reads JSX in js files and a default export by name', () => {
  expect(summary('a.js', 'const App = () => <p>hi</p>;\nexport default App;')).toEqual([
    'export function App 1-1',
  ]);
});

test('reads declaration files', () => {
  expect(summary('a.d.ts', 'export declare function a(): void;\ndeclare const b: 1;')).toEqual([
    'export function a 1-1',
  ]);
});

test('says why a broken file gave nothing', () => {
  expect(parseScript('a.ts', "import './b'; function ( {{{")).toEqual({
    imports: [],
    dynamic: [],
    symbols: [],
    error: expect.stringMatching(/./),
  });
  expect(parseScript('a.ts', '// only words').error).toBeUndefined();
});
