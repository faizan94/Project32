import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { connect } from 'node:net';
import { tmpdir, uptime } from 'node:os';
import { join } from 'node:path';
import { hash } from './store.ts';
import { PRODUCT } from '@p32/core';

interface Claim {
  pid: number;
  port: number;
  at: number;
}

/** The same for every way to name one folder: a link, another spelling, upper or lower case. */
export async function folderKey(root: string): Promise<string> {
  const real = await realpath(root);
  return process.platform === 'win32' ? real.toLowerCase() : real;
}

/**
 * Makes this process the only server for a folder. Changes are queued inside one process,
 * so two servers on one folder would overwrite each other's decisions.
 * Throws when another server has it. Answers with a function that gives the folder back.
 * It is also given back when the process exits.
 */
export async function claimFolder(root: string, port: number, dir = tmpdir()): Promise<() => void> {
  const name = await folderKey(root);
  // Outside the project: only looking at a folder must not write to it.
  const path = join(dir, `${PRODUCT.id}-${hash(name).slice(0, 16)}.lock`);
  const mine = JSON.stringify({ pid: process.pid, port, at: Date.now() } satisfies Claim);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      writeFileSync(path, mine, { flag: 'wx' });
      const release = (): void => {
        process.off('exit', release);
        try {
          if (read(path) === mine) unlinkSync(path);
        } catch {
          // Held for a moment by another program. The next start sees that nobody is there.
        }
      };
      process.on('exit', release);
      return release;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    const text = read(path);
    const other = parse(text);
    if (other && (await isRunning(other))) {
      throw new Error(
        `This folder is already open at http://localhost:${other.port} (process ${other.pid}).\n` +
          `Use that one, or stop it first. If it is not running, delete ${path}`,
      );
    }
    // Left behind by a crash. Read again, in case another start has just replaced it.
    if (text !== null && read(path) === text) unlinkSync(path);
  }
  throw new Error(`Could not claim this folder. Try again, or delete ${path}`);
}

function read(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

function parse(text: string | null): Claim | null {
  try {
    const claim = JSON.parse(text ?? '') as Claim;
    return Number.isInteger(claim.pid) && claim.pid > 0 ? claim : null;
  } catch {
    return null;
  }
}

// A server needs this long at most from its claim to its first answer.
const START_MS = 60_000;

async function isRunning({ pid, port, at }: Claim): Promise<boolean> {
  // After a restart of the machine the same number can belong to any program.
  if (at < Date.now() - uptime() * 1000) return false;
  try {
    process.kill(pid, 0); // only asks, signal 0 stops nothing
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EPERM') return false;
  }
  // The number can belong to another program by now. Our server would be on its port.
  return Date.now() - at < START_MS || (await isListening(port));
}

/** Only connects. That works even when the server is busy, so a slow one is never taken for dead. */
function isListening(port: number): Promise<boolean> {
  return new Promise((done) => {
    const socket = connect({ port, host: '127.0.0.1', timeout: 2000 });
    const answer = (yes: boolean) => () => {
      socket.destroy();
      done(yes);
    };
    socket.on('connect', answer(true));
    socket.on('timeout', answer(true));
    socket.on('error', answer(false));
  });
}
