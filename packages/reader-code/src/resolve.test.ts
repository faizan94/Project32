import { expect, test } from 'vitest';
import { createResolver } from './resolve.ts';

const files: Record<string, string> = {
  'index.ts': '',
  'src/app.ts': '',
  'src/view.tsx': '',
  'src/old.js': '',
  'src/node.mts': '',
  'src/data.json': '',
  'src/logo.svg': '',
  'src/parts/index.ts': '',
  'src/store.test.ts': '',
  'tsconfig.json': `{
    // comments and trailing commas are fine here
    "compilerOptions": { "paths": { "@/*": ["./src/*"], "@/special": ["./src/old.js"], }, },
  }`,
  'packages/core/package.json': '{"name":"@x/core","exports":{".":{"import":"./lib/main.ts"}}}',
  'packages/core/lib/main.ts': '',
  'packages/core/lib/deep.ts': '',
  'packages/ui/package.json':
    '{"name":"ui","main":"dist/index.js","exports":{".":"./dist/index.js","./icons/*":"./src/icons/*.tsx"}}',
  'packages/ui/src/index.ts': '',
  'packages/ui/src/icons/star.tsx': '',
  'packages/app/tsconfig.json': '{"compilerOptions":{"baseUrl":"./src","paths":{"~/*":["*"]}}}',
  'packages/app/src/main.ts': '',
  'packages/app/src/util/math.ts': '',
  'packages/broken/package.json': '{',
};
const resolve = createResolver(Object.keys(files), new Map(Object.entries(files)));

test.each([
  ['src/app.ts', './view', 'src/view.tsx'],
  ['src/app.ts', './view.tsx', 'src/view.tsx'],
  ['src/view.tsx', './app.js', 'src/app.ts'],
  ['src/view.tsx', './view.js', 'src/view.tsx'],
  ['src/app.ts', './old.js', 'src/old.js'],
  ['src/app.ts', './node.mjs', 'src/node.mts'],
  ['src/app.ts', './store.test', 'src/store.test.ts'],
  ['src/app.ts', './data', 'src/data.json'],
  ['src/app.ts', './logo.svg?url', 'src/logo.svg'],
  ['src/app.ts', './parts', 'src/parts/index.ts'],
  ['src/app.ts', '..', 'index.ts'],
  ['index.ts', './src/app', 'src/app.ts'],
  ['src/app.ts', '@/view', 'src/view.tsx'],
  ['src/app.ts', '@/special', 'src/old.js'],
  ['packages/app/src/main.ts', '~/util/math', 'packages/app/src/util/math.ts'],
  ['packages/app/src/main.ts', 'util/math', 'packages/app/src/util/math.ts'],
  ['packages/app/src/main.ts', '@/app', 'src/app.ts'],
  ['src/app.ts', '@x/core', 'packages/core/lib/main.ts'],
  ['src/app.ts', '@x/core/lib/deep', 'packages/core/lib/deep.ts'],
  ['src/app.ts', 'ui', 'packages/ui/src/index.ts'],
  ['src/app.ts', 'ui/icons/star', 'packages/ui/src/icons/star.tsx'],
])('%s importing %s gives %s', (from, specifier, expected) => {
  expect(resolve(from, specifier)).toBe(expected);
});

test.each(['react', '@x/other', 'node:fs', 'virtual:pages', 'https://example.test/a.js'])(
  '%s comes from outside',
  (specifier) => {
    expect(resolve('src/app.ts', specifier)).toBeUndefined();
  },
);

test.each(['./missing', '../../outside', 'ui/missing', '@/missing', '~/missing', '#inner'])(
  '%s should be here, but is not',
  (specifier) => {
    expect(resolve('src/app.ts', specifier)).toBeNull();
  },
);

test('a path pattern for everything does not make a package our own', () => {
  const config =
    '{"compilerOptions":{"paths":{"*":["./types/*"],"react":["./node_modules/react"]}}}';
  const loose = createResolver(['a.ts'], new Map([['tsconfig.json', config]]));
  expect(loose('a.ts', 'left-pad')).toBeUndefined();
  expect(loose('a.ts', 'react')).toBeUndefined();
});
