import { existsSync } from 'node:fs';
import { delimiter, dirname, extname, isAbsolute, join, resolve } from 'node:path';

export interface Launch {
  file: string;
  /** Arguments that must come before ours, like the script node should run. */
  prefix: string[];
}

const SCRIPT = /\.[cm]?js$/i;
const PACKAGE = join('node_modules', '@anthropic-ai', 'claude-code');

/**
 * Finds what to spawn, never through a shell, so arguments need no escaping.
 * On Windows an npm install puts a .cmd shim on PATH, which spawn cannot run,
 * so we go to the program the shim points at.
 */
export function findLaunch(
  command: string,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): Launch {
  if (SCRIPT.test(command)) return { file: process.execPath, prefix: [resolve(command)] };
  if (platform !== 'win32' || extname(command).toLowerCase() === '.exe') {
    return { file: command, prefix: [] };
  }

  const isPath = isAbsolute(command) || /[\\/]/.test(command);
  const path = env.PATH ?? env.Path ?? '';
  const dirs = isPath ? [dirname(resolve(command))] : path.split(delimiter).filter(Boolean);
  const name = isPath ? command.slice(dirname(command).length + 1) : command;
  const base = name.replace(/\.(cmd|ps1)$/i, '');

  for (const dir of dirs) {
    const exe = join(dir, `${base}.exe`);
    if (existsSync(exe)) return { file: exe, prefix: [] };
    if (!existsSync(join(dir, `${base}.cmd`))) continue;
    const native = join(dir, PACKAGE, 'bin', 'claude.exe');
    if (existsSync(native)) return { file: native, prefix: [] };
    const script = join(dir, PACKAGE, 'cli.js');
    if (existsSync(script)) return { file: process.execPath, prefix: [script] };
  }
  throw new Error(`Claude Code was not found (looked for "${command}"). Is it installed?`);
}

// The user's own settings that the CLI needs. They are passed on untouched.
const KEEP = new Set(['CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_GIT_BASH_PATH']);
const DROP =
  /^(CLAUDECODE$|CLAUDE_CODE_|CLAUDE_AGENT_SDK_|CLAUDE_PREVIEW_|CLAUDE_PID$|CLAUDE_EFFORT$|ANTHROPIC_)/i;

/**
 * Environment for the child. Removes what makes it think it runs inside another
 * Claude Code session, and API settings that would bypass the subscription login.
 */
export function childEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(env).filter(([key]) => KEEP.has(key) || !DROP.test(key)),
  );
}
