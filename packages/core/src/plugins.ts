import type { MapDoc } from './map.ts';
import type { Value } from './points.ts';

/** Where a reader gets files from: the disk, a git commit, or anything else. */
export interface FileSource {
  /** Repo relative paths with forward slashes, sorted. Ignored files are left out. */
  list(): Promise<string[]>;
  read(path: string): Promise<string>;
}

/** Turns source material into a map. Must give the same map for the same input. */
export interface Reader {
  id: string;
  name: string;
  read(source: FileSource): Promise<MapDoc>;
}

export interface ModelInfo {
  id: string;
  name: string;
  /** True when using it can cost extra. */
  paid?: boolean;
}

export interface WorkRequest {
  prompt: string;
  system?: string;
  model?: string;
  /** JSON Schema. When set, the result's data follows it. */
  schema?: Record<string, unknown>;
  signal?: AbortSignal;
}

export interface WorkResult {
  text: string;
  /** Parsed answer when a schema was given. */
  data?: unknown;
  model: string;
  durationMs: number;
}

/** Does the work behind a box. Swappable: Claude today, anything else later. */
export interface Worker {
  id: string;
  name: string;
  models(): ModelInfo[];
  /** onText gets pieces of the answer as they arrive. */
  run(request: WorkRequest, onText?: (piece: string) => void): Promise<WorkResult>;
}

export interface RunRequest {
  /** A separate copy of one version of the project. Never the person's own folder. */
  dir: string;
  /** Module text. Its default export returns the measured value. */
  script: string;
  timeoutMs: number;
  signal?: AbortSignal;
}
/** Either `actual` or `problem` is set. There is no "passed": a runner does not judge. */
export interface RunAnswer {
  actual?: Value;
  problem?: string;
  output: string;
  ms: number;
}
/** Runs a small script against a copy of the project. */
export interface Runner {
  id: string;
  name: string;
  /** Why it cannot run on this computer, or null. */
  problem(): string | null;
  run(request: RunRequest): Promise<RunAnswer>;
}
