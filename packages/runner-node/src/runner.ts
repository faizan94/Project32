import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { RunAnswer, RunRequest, Runner, Value } from '@p32/core';

const HARNESS = fileURLToPath(new URL('./harness.mjs', import.meta.url));
const MAX_OUTPUT = 1024 * 1024;
// A value is shown on screen and kept in the review.
const MAX_TEXT = 1_000;
// Needed for enum and constructor properties. Not every Node has it.
const TYPES = '--experimental-transform-types';

/** From this version on Node runs TypeScript by itself. */
function runsTypeScript(version: string): boolean {
  const [major = 0, minor = 0] = version.split('.').map(Number);
  if (major === 22) return minor >= 18;
  return major === 23 ? minor >= 6 : major > 23;
}

/** Runs a script in its own Node process, which may read the copy and do nothing else. */
export function createNodeRunner(version = process.versions.node): Runner {
  const problem = (): string | null =>
    runsTypeScript(version)
      ? null
      : `Examples need Node 22.18 or newer. This computer runs ${version}.`;
  return {
    id: 'node',
    name: 'Node',
    problem,
    async run(request) {
      const reason = problem();
      if (reason) return { problem: reason, output: '', ms: 0 };
      return runScript(request);
    },
  };
}

async function runScript({ dir, script, timeoutMs, signal }: RunRequest): Promise<RunAnswer> {
  signal?.throwIfAborted();
  const copy = await realpath(dir);
  const name = `p32-${randomBytes(8).toString('hex')}`;
  const [harness, file] = [join(copy, `${name}.mjs`), join(copy, `${name}-example.mts`)];
  const mark = randomBytes(16).toString('hex');
  // Installed packages may be a link to the real folder. Node checks where a file really is.
  const packages = await realpath(join(copy, 'node_modules')).catch(() => null);
  try {
    await Promise.all([copyFile(HARNESS, harness), writeFile(file, script)]);
    const args = [
      '--permission',
      '--no-warnings',
      ...(process.allowedNodeEnvironmentFlags.has(TYPES) ? [TYPES] : []),
      ...[copy, ...(packages ? [packages] : [])].map((path) => `--allow-fs-read=${path}`),
      ...[harness, file, mark],
    ];
    const started = performance.now();
    const { output, stopped } = await runNode(args, copy, timeoutMs, signal);
    const ms = Math.round(performance.now() - started);
    const at = output.lastIndexOf(`\n${mark}`);
    const printed = withoutPlace(at < 0 ? output : output.slice(0, at), copy).trim();
    if (stopped) return { problem: stopped, output: printed, ms };
    if (at < 0) return { problem: 'it ended before it gave a value.', output: printed, ms };
    const line = output.slice(at + mark.length + 1).split('\n')[0] ?? '';
    return { ...(await read(JSON.parse(line) as Report, copy)), output: printed, ms };
  } finally {
    await Promise.all([harness, file].map((path) => rm(path, { force: true })));
  }
}

/** What the harness prints. */
interface Report {
  actual?: Value;
  /** What it gave back when that is no plain value. */
  odd?: string;
  error?: string;
  code?: string;
  /** What it tried and was not allowed to do. */
  refused?: string;
}

async function read(report: Report, copy: string): Promise<Pick<RunAnswer, 'actual' | 'problem'>> {
  if (report.refused)
    return { problem: `it tried to ${report.refused}, which is not allowed here.` };
  if (report.error !== undefined) return { problem: await reasonOf(report.error, copy) };
  if (report.odd) return { problem: `it gave back ${report.odd}, not one plain value.` };
  if (typeof report.actual === 'string' && report.actual.length > MAX_TEXT)
    return { problem: `it gave back a text of more than ${MAX_TEXT} characters.` };
  const { actual = null } = report;
  return { actual: typeof actual === 'string' ? withoutPlace(actual, copy) : actual };
}

/** An error of Node in words, so the person knows what is missing. */
async function reasonOf(error: string, copy: string): Promise<string> {
  const [, kind, missing = ''] = /^Cannot find (package|module) '(.+?)'/.exec(error) ?? [];
  if (kind && isAbsolute(missing)) {
    const path = relative(copy, missing).replaceAll('\\', '/');
    const beside = await readdir(dirname(missing)).catch(() => []);
    const same = beside.some((name) => basename(name, extname(name)) === basename(missing));
    if (!same) return `it needs ${path}, which is not in this version.`;
    return `it imports ${path} without its file ending, which Node cannot follow.`;
  }
  if (/^[@~]\//.test(missing))
    return `it uses the short path ${missing}, which only the project's own build tool can follow.`;
  if (kind) return `it needs the package ${missing}.`;
  const name = /^The requested module '(.+?)' does not provide an export named '(.+?)'/.exec(error);
  if (name) return `it needs ${name[2]} from ${name[1]}, which is not in this version.`;
  const ending = /^Unknown file extension "(.+?)"/.exec(error);
  if (ending) return `Node cannot run ${ending[1]} files.`;
  return withoutPlace(error.split('\n')[0] ?? '', copy).slice(0, 500) || 'an error without words.';
}

/** The place of the copy says nothing to the person, and is different every time. */
function withoutPlace(text: string, copy: string): string {
  const places = [pathToFileURL(copy).href, copy, copy.replaceAll('\\', '/')];
  return places.reduce(
    (rest, place) => rest.replaceAll(`${place}/`, '').replaceAll(`${place}\\`, ''),
    text,
  );
}

/** Rejects only when it was cancelled or Node could not start. */
function runNode(
  args: string[],
  cwd: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<{ output: string; stopped?: string }> {
  return new Promise((done, fail) => {
    // No keys or tokens of the person reach the code.
    const env = Object.fromEntries(
      ['PATH', 'SystemRoot', 'TEMP'].flatMap((key) =>
        process.env[key] ? [[key, process.env[key]]] : [],
      ),
    );
    const child = spawn(process.execPath, args, {
      cwd,
      env,
      signal,
      killSignal: 'SIGKILL',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const pieces: Buffer[] = [];
    let size = 0;
    let stopped: string | undefined;
    let failed: Error | undefined;
    const stop = (reason: string): void => {
      stopped ??= reason;
      child.kill('SIGKILL');
    };
    const timer = setTimeout(
      () => stop(`it was not done after ${timeoutMs / 1000} seconds.`),
      timeoutMs,
    );
    const onData = (chunk: Buffer): void => {
      if (size > MAX_OUTPUT) return;
      size += chunk.length;
      pieces.push(chunk);
      if (size > MAX_OUTPUT) stop('it printed more than 1 MB.');
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (error) => {
      failed = error;
      if (child.pid === undefined) finish();
    });
    child.on('close', finish);
    // Waits for the end of the process also when cancelled, so the copy can be deleted.
    function finish(): void {
      clearTimeout(timer);
      if (failed) return fail(failed);
      const output = Buffer.concat(pieces).toString('utf8').replaceAll('\r\n', '\n');
      done({ output, ...(stopped ? { stopped } : {}) });
    }
  });
}
