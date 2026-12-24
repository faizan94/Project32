// Runs inside the child process, before any code of the project. It switches off what an example
// may not do, runs the script, and prints a mark with the value. A seat belt, not a sandbox.
import childProcess from 'node:child_process';
import dgram from 'node:dgram';
import dns from 'node:dns';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import { pathToFileURL } from 'node:url';
import workers from 'node:worker_threads';

const [node, , file, mark] = process.argv;
// The code under test must not see the mark, or it could print a value of its own.
process.argv = [node, file];
const print = process.stdout.write.bind(process.stdout);
const exit = process.exit.bind(process);

/** The first thing that was refused. A script may catch the error, but its value is then no result. */
let refused;
const DENIED = {
  FileSystemWrite: 'write a file',
  FileSystemRead: 'read a file outside the project',
  ChildProcess: 'start another program',
  WorkerThreads: 'start another thread',
};
const note = (error) => {
  if (error?.code === 'ERR_ACCESS_DENIED') refused ??= DENIED[error.permission] ?? 'leave the copy';
};
const off = (what) =>
  function () {
    refused ??= what;
    throw Object.assign(new Error(`Not allowed while examples run: ${what}.`), {
      code: 'ERR_ACCESS_DENIED',
    });
  };

const NETWORK = 'use the network';
net.Socket.prototype.connect = off(NETWORK);
net.Server.prototype.listen = off(NETWORK);
dgram.createSocket = off(NETWORK);
for (const api of [dns, dns.promises, dns.Resolver.prototype, dns.promises.Resolver.prototype])
  for (const name of Object.getOwnPropertyNames(api))
    if (/^(lookup|resolve|reverse)/.test(name)) api[name] = off(NETWORK);
workers.Worker = off(DENIED.WorkerThreads);

// Node refuses these itself. This only remembers that it did.
for (const api of [fs, fs.promises, childProcess])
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
print(`\n${mark}${JSON.stringify({ ...answer, refused })}\n`, () => exit(0));
