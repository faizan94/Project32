import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll } from 'vitest';
import type { ReviewState, StreamEvent, WorkRequest } from '@p32/core';
import { createApp } from './app.ts';
import { createProject } from './project.ts';

const roots: string[] = [];
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true, maxRetries: 5 });
});

export function tempFolder(): string {
  const root = mkdtempSync(join(tmpdir(), 'p32 folder-'));
  roots.push(root);
  return root;
}

export function writeIn(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

export const git = (root: string, ...args: string[]): string =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();

export function makeRepo(root: string): void {
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.name', 'Tester');
  git(root, 'config', 'user.email', 't@example.test');
  git(root, 'config', 'commit.gpgsign', 'false');
  git(root, 'config', 'core.autocrlf', 'false');
}

export function commitAll(root: string, message = 'change'): void {
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', message);
}

/** The app on a folder, plus helpers for the steps of a review. */
export async function openApp(root: string) {
  const project = await createProject(root);
  const app = createApp(project, join(root, 'no-ui'));
  const request = (method: string, path: string, body?: unknown, headers = {}) =>
    app.request(`http://localhost/api${path}`, {
      method,
      headers: { host: 'localhost', 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  async function call<T>(method: string, path: string, body?: unknown, headers = {}) {
    const response = await request(method, path, body, headers);
    return { status: response.status, data: (await response.json()) as T };
  }
  const start = (base: string, head: string, intent = '') =>
    call<ReviewState>('POST', '/reviews', { title: 'Check', intent, base, head });
  const state = (id: string) => call<ReviewState>('GET', `/reviews/${id}`);
  const okAll = ({ review, fingerprints }: ReviewState) =>
    call<ReviewState>('PUT', `/reviews/${review.id}/files`, {
      paths: Object.keys(fingerprints),
      verdict: 'ok',
      fingerprints,
    });
  const close = (id: string, verdict: 'approved' | 'rejected' = 'approved') =>
    call<ReviewState & { error?: string }>('POST', `/reviews/${id}/approval`, {
      verdict,
      note: '',
    });

  /** Answers AI requests without the real AI, and keeps what was asked. */
  function fakeAi(text: string, data?: unknown): WorkRequest[] {
    const asked: WorkRequest[] = [];
    project.worker.run = async (work, onText) => {
      asked.push(work);
      onText?.(text);
      return { text, data, model: work.model ?? '', durationMs: 1 };
    };
    return asked;
  }
  async function events(path: string, body: unknown): Promise<StreamEvent[]> {
    const text = await (await request('POST', path, body)).text();
    return [...text.matchAll(/^data: ?(.*)$/gm)].map((m) => JSON.parse(m[1] ?? '') as StreamEvent);
  }

  return { project, call, start, state, okAll, close, fakeAi, events };
}

/** Reads reuse git lookups for a moment. Verdicts and approvals never do. */
export const settle = () => new Promise((done) => setTimeout(done, 800));
