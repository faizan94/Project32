import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ModelInfo, WorkRequest, WorkResult, Worker } from '@p32/core';
import { createOutputReader } from './output.ts';
import { runCli } from './process.ts';
import { PRODUCT } from '@p32/core';

export interface ClaudeWorkerOptions {
  /** Program name, path, or a .js file to run with node. */
  command?: string;
  defaultModel?: string;
  /** Folder the CLI runs in. Default: a new empty temp folder per run. */
  cwd?: string;
  timeoutMs?: number;
}

export interface ClaudeCheck {
  available: boolean;
  reason?: string;
  version?: string;
}

export type ClaudeWorker = Worker & { check(): Promise<ClaudeCheck> };

const MODELS: ModelInfo[] = [
  { id: 'opus', name: 'Opus 5.6' },
  { id: 'sonnet', name: 'Sonnet 5.6' },
  { id: 'haiku', name: 'Haiku 5.5' },
  { id: 'fable', name: 'Fable 5.2', paid: true },
];

const DEFAULT_SYSTEM = 'You are a helpful assistant. Answer the request directly.';
// A schema answer takes a tool turn, plus room for one retry.
const MAX_TURNS = 4;

export function createClaudeWorker(options: ClaudeWorkerOptions = {}): ClaudeWorker {
  const command = options.command ?? 'claude';
  const defaultModel = options.defaultModel ?? 'sonnet';
  const timeoutMs = options.timeoutMs ?? 5 * 60_000;

  async function run(request: WorkRequest, onText?: (piece: string) => void): Promise<WorkResult> {
    const started = Date.now();
    const model = request.model ?? defaultModel;
    const temp = await mkdtemp(join(tmpdir(), `${PRODUCT.id}-claude-`));
    try {
      // A file keeps long, multi line system prompts off the command line.
      const systemFile = join(temp, 'system.txt');
      await writeFile(systemFile, request.system || DEFAULT_SYSTEM, 'utf8');
      const emptyDir = join(temp, 'work');
      await mkdir(emptyDir);

      const args = [
        '-p',
        '--output-format',
        'stream-json',
        '--verbose',
        '--model',
        model,
        '--system-prompt-file',
        systemFile,
        '--tools',
        '',
        '--max-turns',
        String(MAX_TURNS),
        // No CLAUDE.md, hooks, plugins or MCP servers. Login still works.
        '--safe-mode',
        '--strict-mcp-config',
        '--no-session-persistence',
      ];
      if (onText) args.push('--include-partial-messages');
      if (request.schema) args.push('--json-schema', JSON.stringify(request.schema));

      const output = createOutputReader(onText);
      const exit = await runCli({
        command,
        args,
        input: request.prompt,
        cwd: options.cwd ?? emptyDir,
        timeoutMs,
        signal: request.signal,
        onLine: output.line,
        isDone: () => output.result() !== undefined,
      });

      const result = output.result();
      if (!result || result.is_error || exit.code !== 0) {
        const detail =
          (result?.is_error && (result.result || result.errors?.join(' ') || result.subtype)) ||
          exit.stderr.trim().slice(-500) ||
          (result ? '' : 'no result was returned');
        throw new Error(`Claude failed (exit ${exit.code}): ${detail}`);
      }
      const data = result.structured_output;
      if (request.schema && data === undefined) {
        throw new Error('Claude returned no data for the schema.');
      }
      return {
        text: result.result || (data === undefined ? '' : JSON.stringify(data)),
        ...(request.schema ? { data } : {}),
        model,
        durationMs: Date.now() - started,
      };
    } finally {
      // A leftover temp folder must not turn a good answer into an error.
      await rm(temp, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
    }
  }

  async function check(): Promise<ClaudeCheck> {
    const ask = (args: string[]) => runCli({ command, args, timeoutMs: 30_000 });
    try {
      const { code, stdout, stderr } = await ask(['--version']);
      if (code !== 0) return { available: false, reason: stderr.trim() || 'Claude Code failed.' };
      const version = stdout.trim().split(/\s/)[0];
      // The CLI's own status command. We only look at whether someone is signed in.
      const status = await ask(['auth', 'status']);
      if (/"loggedIn"\s*:\s*false/.test(status.stdout)) {
        const reason = 'Claude Code is not signed in. Run `claude auth login`.';
        return { available: false, reason, version };
      }
      return { available: true, version };
    } catch (error) {
      return { available: false, reason: (error as Error).message };
    }
  }

  return { id: 'claude', name: 'Claude', models: () => MODELS.map((m) => ({ ...m })), run, check };
}
