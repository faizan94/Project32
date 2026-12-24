import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { spawnGit } from './run.ts';

/** How long the git process stays alive with nothing to do. */
const IDLE_MS = 500;

interface Pending {
  resolve(content: Buffer): void;
  reject(error: Error): void;
}

/** Reads many blobs through one `git cat-file --batch` process. Answers come in request order. */
export class BlobReader {
  private readonly root: string;
  private child: ChildProcessWithoutNullStreams | null = null;
  private exited: Promise<void> = Promise.resolve();
  private queue: Pending[] = [];
  private chunks: Buffer[] = [];
  private buffered = 0;
  /** Bytes of the current blob plus its newline, or null while waiting for the header. */
  private wanted: number | null = null;
  private idle: NodeJS.Timeout | undefined;

  constructor(root: string) {
    this.root = root;
  }

  read(sha: string): Promise<Buffer> {
    clearTimeout(this.idle);
    const child = this.child ?? this.start();
    return new Promise((resolve, reject) => {
      this.queue.push({ resolve, reject });
      child.stdin.write(`${sha}\n`);
    });
  }

  /** Waits for queued reads, then ends the process. */
  close(): Promise<void> {
    clearTimeout(this.idle);
    this.child?.stdin.end();
    this.child = null;
    return this.exited;
  }

  private start(): ChildProcessWithoutNullStreams {
    const child = spawnGit(this.root, ['cat-file', '--batch']);
    // Each process gets its own queue, so a closing one cannot disturb the next.
    const queue: Pending[] = [];
    this.queue = queue;
    this.chunks = [];
    this.buffered = 0;
    this.wanted = null;
    let stderr = '';
    child.stderr.on('data', (data: Buffer) => (stderr += data.toString()));
    child.stdin.on('error', () => {});
    child.stdout.on('data', (data: Buffer) => this.receive(data, queue));
    this.exited = new Promise((done) => {
      const fail = (reason: string) => {
        if (this.child === child) this.child = null;
        for (const pending of queue.splice(0)) pending.reject(new Error(`git cat-file: ${reason}`));
        done();
      };
      child.on('error', (error) => fail(error.message));
      child.on('close', (code) => fail(stderr.trim() || `exited with ${code}`));
    });
    this.child = child;
    return child;
  }

  private receive(data: Buffer, queue: Pending[]): void {
    this.chunks.push(data);
    this.buffered += data.length;
    // Join only when a whole piece may be there, so large files stay cheap.
    while (this.wanted === null ? this.buffered > 0 : this.buffered >= this.wanted) {
      const all = this.chunks.length === 1 ? this.chunks[0]! : Buffer.concat(this.chunks);
      this.chunks = [all];
      if (this.wanted === null) {
        const end = all.indexOf(10);
        if (end < 0) return;
        const header = all.toString('utf8', 0, end);
        this.keep(all.subarray(end + 1));
        const size = /^\S+ \S+ (\d+)$/.exec(header)?.[1];
        if (size === undefined) this.settle(queue, new Error(`git cat-file: ${header}`));
        else this.wanted = Number(size) + 1;
      } else {
        const content = Buffer.from(all.subarray(0, this.wanted - 1));
        this.keep(all.subarray(this.wanted));
        this.wanted = null;
        this.settle(queue, content);
      }
    }
  }

  private keep(rest: Buffer): void {
    this.chunks = rest.length ? [rest] : [];
    this.buffered = rest.length;
  }

  private settle(queue: Pending[], result: Buffer | Error): void {
    const pending = queue.shift();
    if (result instanceof Error) pending?.reject(result);
    else pending?.resolve(result);
    if (queue.length === 0 && this.child) this.idle = setTimeout(() => void this.close(), IDLE_MS);
  }
}
