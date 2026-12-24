// Runs inside the child process, before any code of the project. It switches off what an example
// may not do, runs the script, and prints a mark with the value. A seat belt, not a sandbox: this
// file and the code share one process. Code written to attack it can still change built-in
// functions the harness or Node uses, and forge its own value or look for a way out that way.
import crypto from 'node:crypto';
import fs from 'node:fs';
import Module, { registerHooks, syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const [node, , file, mark] = process.argv;
// The code under test must not see the mark, or it could print a value of its own.
process.argv = [node, file];
const print = process.stdout.write.bind(process.stdout);
const end = process.reallyExit.bind(process);
const { stringify } = JSON;

/** The first thing that was refused. A script may catch the error, but its value is then no result. */
let refused;
const DENIED = {
  FileSystemWrite: 'write a file',
  FileSystemRead: 'read a file outside the project',
};
const note = (error) => {
  if (error?.code === 'ERR_ACCESS_DENIED') refused ??= DENIED[error.permission] ?? 'leave the copy';
};
const refuse = (what) => {
  refused ??= what;
  throw Object.assign(new Error(`Not allowed while examples run: ${what}.`), {
    code: 'ERR_ACCESS_DENIED',
  });
};
const off = (what) => () => refuse(what);

// Only these parts of Node can be loaded. The others reach files (node:sqlite), programs or the
// network in ways that the permissions of Node do not cover.
const ALLOWED = new Set(
  (
    'assert assert/strict async_hooks buffer console constants crypto diagnostics_channel events ' +
    'fs fs/promises module os path path/posix path/win32 perf_hooks punycode querystring readline ' +
    'stream stream/consumers stream/promises stream/web string_decoder timers timers/promises tty ' +
    'url util util/types zlib'
  )
    .split(' ')
    .map((name) => `node:${name}`),
);
registerHooks({
  resolve(specifier, context, next) {
    const found = next(specifier, context);
    if (found.url.startsWith('node:') && !ALLOWED.has(found.url)) refuse(`use ${found.url}`);
    return found;
  },
});
// Hooks added later would run before this one.
Module.registerHooks = Module.register = off('change how files are loaded');

const PROGRAMS = 'control a program';
for (const name of ['kill', '_kill', '_debugProcess', 'execve', 'abort', 'dlopen'])
  Object.defineProperty(process, name, { value: off(PROGRAMS) });
for (const name of ['binding', '_linkedBinding', 'getBuiltinModule'])
  Object.defineProperty(process, name, { value: off('use the inside of Node') });
for (const name of ['exit', 'reallyExit'])
  Object.defineProperty(process, name, { value: off('end the run early') });
// The report shows the mark.
for (const name of ['ppid', 'report']) Object.defineProperty(process, name, { value: undefined });
os.setPriority = off(PROGRAMS);
crypto.setEngine = off(PROGRAMS);
// fetch does not load a module, but it does connect.
net.Socket.prototype.connect = off('use the network');

// Node refuses these itself. This only remembers that it did.
for (const api of [fs, fs.promises])
  for (const [name, original] of Object.entries(api)) {
    if (typeof original !== 'function' || /^[A-Z_]/.test(name)) continue;
    const watched = function (...args) {
      const last = args.at(-1);
      if (typeof last === 'function')
        args[args.length - 1] = function (error, ...rest) {
          note(error);
          return last.call(this, error, ...rest);
        };
      try {
        const result = original.apply(this, args);
        if (result instanceof Promise) result.catch(note);
        return result;
      } catch (error) {
        note(error);
        throw error;
      }
    };
    api[name] = Object.assign(watched, original);
  }
syncBuiltinESMExports();

const describe = (value) => {
  if (value === undefined) return 'no value';
  if (typeof value === 'number') return String(value);
  return Array.isArray(value) ? 'a list' : `a value of type ${typeof value}`;
};

// Mistakes in the code or the script, and what Node refuses. No project says "no" this way.
const isCrash = (error) =>
  [TypeError, ReferenceError, RangeError, SyntaxError].some((kind) => error instanceof kind) ||
  /^E[A-Z_]+$/.test(error?.code ?? '');

let stopped;
/**
 * The one way for a script to measure a refusal. The words of the error are in the value, so
 * nobody has to guess whether the code said no or something else went wrong.
 */
async function attempt(action) {
  try {
    await action();
    return 'went through';
  } catch (error) {
    if (isCrash(error)) throw error;
    stopped ??= `stopped: ${error?.message || error?.name || String(error)}`;
    return stopped;
  }
}

let answer;
try {
  const run = (await import(pathToFileURL(file).href)).default;
  const value = typeof run === 'function' ? await run({ attempt }) : run;
  // An error nobody waited for ends the process here, before a value is printed.
  await new Promise((done) => setImmediate(done));
  if (stopped !== undefined && value !== stopped)
    throw new Error(`Not told by the script: ${stopped}`);
  const plain =
    value === null || ['string', 'boolean'].includes(typeof value) || Number.isFinite(value);
  answer = plain ? { actual: value } : { odd: describe(value) };
} catch (error) {
  note(error?.cause);
  note(error);
  answer = { error: String(error?.message ?? error), code: error?.code };
}
print(`\n${mark}${stringify({ ...answer, refused })}\n`, () => end(0));
