import { posix } from 'node:path';

const BY_EXTENSION: Record<string, string> = {
  ts: 'ts',
  mts: 'ts',
  cts: 'ts',
  tsx: 'tsx',
  js: 'js',
  mjs: 'js',
  cjs: 'js',
  jsx: 'jsx',
  json: 'json',
  jsonc: 'jsonc',
  css: 'css',
  scss: 'scss',
  sass: 'sass',
  less: 'less',
  html: 'html',
  htm: 'html',
  vue: 'vue',
  svelte: 'svelte',
  astro: 'astro',
  md: 'md',
  mdx: 'mdx',
  py: 'py',
  go: 'go',
  rs: 'rust',
  rb: 'ruby',
  php: 'php',
  java: 'java',
  kt: 'kotlin',
  swift: 'swift',
  dart: 'dart',
  c: 'c',
  h: 'c',
  cc: 'cpp',
  cpp: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  sh: 'bash',
  bash: 'bash',
  ps1: 'powershell',
  bat: 'bat',
  sql: 'sql',
  graphql: 'graphql',
  gql: 'graphql',
  prisma: 'prisma',
  proto: 'proto',
  tf: 'terraform',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'toml',
  ini: 'ini',
  xml: 'xml',
  svg: 'xml',
};

/** Programming languages without a parser here, so what their files use is not known. */
const NOT_READ: Record<string, string> = {
  vue: 'Vue',
  svelte: 'Svelte',
  astro: 'Astro',
  py: 'Python',
  go: 'Go',
  rs: 'Rust',
  rb: 'Ruby',
  php: 'PHP',
  java: 'Java',
  kt: 'Kotlin',
  kts: 'Kotlin',
  scala: 'Scala',
  groovy: 'Groovy',
  swift: 'Swift',
  dart: 'Dart',
  c: 'C',
  h: 'C',
  cc: 'C++',
  cpp: 'C++',
  cxx: 'C++',
  hpp: 'C++',
  cs: 'C#',
  fs: 'F#',
  vb: 'Visual Basic',
  ex: 'Elixir',
  exs: 'Elixir',
  erl: 'Erlang',
  hs: 'Haskell',
  clj: 'Clojure',
  lua: 'Lua',
  pl: 'Perl',
  r: 'R',
  jl: 'Julia',
  zig: 'Zig',
  sol: 'Solidity',
  sh: 'Shell',
  bash: 'Shell',
  ps1: 'PowerShell',
  bat: 'Batch',
  cmd: 'Batch',
};

const ending = (path: string): string => posix.extname(path).slice(1).toLowerCase();

/** The name of the language when it is one we cannot read. Not for text, styles or data. */
export function unreadLanguage(path: string): string | undefined {
  const extension = ending(path);
  return Object.hasOwn(NOT_READ, extension) ? NOT_READ[extension] : undefined;
}

/** Language name used for highlighting, or '' when unknown. */
export function languageOf(path: string): string {
  const extension = ending(path);
  return Object.hasOwn(BY_EXTENSION, extension) ? BY_EXTENSION[extension]! : '';
}

const SCRIPTS = new Set(['ts', 'tsx', 'js', 'jsx']);

/** True for the JS and TS files we can parse. */
export const isScript = (path: string): boolean => SCRIPTS.has(languageOf(path));
