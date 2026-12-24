import { posix } from 'node:path';
import { DATA_DIR } from '@p32/core';

export const MAX_BYTES = 1024 * 1024;

const SKIPPED_FOLDERS = new Set(['node_modules', 'dist', '.git', DATA_DIR]);
const LOCK_FILES = new Set([
  'package-lock.json',
  'npm-shrinkwrap.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'bun.lock',
  'bun.lockb',
  'deno.lock',
  'composer.lock',
  'Cargo.lock',
  'Gemfile.lock',
  'Pipfile.lock',
  'poetry.lock',
  'uv.lock',
  'go.sum',
]);
const BINARY_EXTENSIONS = new Set(
  (
    'png jpg jpeg gif webp avif bmp ico icns tif tiff heic psd ' +
    'mp3 wav ogg flac m4a mp4 mov avi mkv webm ' +
    'woff woff2 ttf otf eot ' +
    'pdf doc docx xls xlsx ppt pptx ' +
    'zip gz tgz bz2 xz 7z rar tar jar ' +
    'exe dll so dylib node wasm bin class pyc o a ' +
    'db sqlite sqlite3 glb'
  ).split(' '),
);

/** True for pictures, fonts and such, going by the name. */
export const isBinaryName = (path: string): boolean =>
  BINARY_EXTENSIONS.has(posix.extname(path).slice(1).toLowerCase());

/** False for paths that never get a box, whichever source lists them. */
export function isMapped(path: string): boolean {
  const folders = path.split('/').slice(0, -1);
  return (
    !folders.some((folder) => SKIPPED_FOLDERS.has(folder)) &&
    !LOCK_FILES.has(posix.basename(path)) &&
    !isBinaryName(path)
  );
}

/** False for big and binary files. Like git, a zero byte near the start means binary. */
export const isMappedText = (text: string): boolean =>
  Buffer.byteLength(text) <= MAX_BYTES && !text.slice(0, 8000).includes('\0');
