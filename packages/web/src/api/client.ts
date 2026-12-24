import type {
  ApiError,
  ApprovalRequest,
  BriefRequest,
  CallReply,
  CallRequest,
  ChatRequest,
  DriftRequest,
  DriftResult,
  ExplainRequest,
  ExplainResult,
  FileContent,
  FilePatch,
  MakeRequest,
  MakeResult,
  MapDiff,
  MapDoc,
  ModelList,
  NewReview,
  Overlay,
  ProjectInfo,
  PullRequestRefs,
  RefList,
  ReviewEdit,
  ReviewState,
  ReviewSummary,
  SeenRequest,
  StreamEvent,
  VerdictRequest,
} from '@p32/core';
import { readEvents } from './sse.ts';

type Params = Record<string, string | undefined>;

function url(path: string, params: Params = {}): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params))
    if (value !== undefined) query.set(name, value);
  return `/api${path}${query.size > 0 ? `?${query}` : ''}`;
}

const isApiError = (body: unknown): body is ApiError =>
  typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string';

/** Sends a request. A failed one throws with the text the server gave. */
async function send(path: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new Error('The local server does not answer. Is it running?', { cause: error });
  }
  if (response.ok) return response;
  const body: unknown = await response.json().catch(() => null);
  throw new Error(
    isApiError(body) ? body.error : `The server answered with status ${response.status}.`,
  );
}

async function get<T>(path: string, params?: Params): Promise<T> {
  return (await (await send(url(path, params), {})).json()) as T;
}

const withBody = (method: string, body: unknown, signal?: AbortSignal): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
  signal: signal ?? null,
});

async function write<T>(
  method: string,
  path: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<T> {
  return (await (await send(url(path), withBody(method, body, signal))).json()) as T;
}

async function remove<T>(path: string): Promise<T> {
  return (await (await send(url(path), { method: 'DELETE' })).json()) as T;
}

const review = (id: string): string => `/reviews/${encodeURIComponent(id)}`;

/** One function for every route in core/api.ts. */
export const api = {
  project: () => get<ProjectInfo>('/project'),
  refs: () => get<RefList>('/refs'),
  saveSnapshot: (note: string) => write<RefList>('POST', '/snapshots', { note }),
  map: (ref?: string) => get<MapDoc>('/map', { ref }),
  file: (path: string, ref?: string) => get<FileContent>('/file', { path, ref }),
  diff: (base: string, head: string) => get<MapDiff>('/diff', { base, head }),
  patch: (base: string, head: string, path: string) =>
    get<FilePatch>('/patch', { base, head, path }),

  overlay: () => get<Overlay>('/overlay'),
  saveOverlay: (overlay: Overlay) => write<Overlay>('PUT', '/overlay', overlay),

  reviews: () => get<ReviewSummary[]>('/reviews'),
  createReview: (body: NewReview) => write<ReviewState>('POST', '/reviews', body),
  review: (id: string) => get<ReviewState>(review(id)),
  editReview: (id: string, body: ReviewEdit) => write<ReviewState>('PATCH', review(id), body),
  deleteReview: (id: string) => remove<{ ok: true }>(review(id)),
  setVerdict: (id: string, body: VerdictRequest) =>
    write<ReviewState>('PUT', `${review(id)}/files`, body),
  markSeen: (id: string, body: SeenRequest) =>
    write<ReviewState>('POST', `${review(id)}/events`, body),
  settle: (id: string, body: ApprovalRequest) =>
    write<ReviewState>('POST', `${review(id)}/approval`, body),
  reopen: (id: string) => remove<ReviewState>(`${review(id)}/approval`),
  reviewDiff: (id: string) => get<MapDiff>(`${review(id)}/diff`),
  reviewPatch: (id: string, path: string) => get<FilePatch>(`${review(id)}/patch`, { path }),
  record: (id: string) => get<{ markdown: string }>(`${review(id)}/record`),
  pullRequest: (number: number) => write<PullRequestRefs>('POST', '/pull-requests', { number }),

  models: () => get<ModelList>('/models'),
  explain: (body: ExplainRequest, signal: AbortSignal) =>
    write<ExplainResult>('POST', '/ai/explain', body, signal),
  drift: (body: DriftRequest, signal: AbortSignal) =>
    write<DriftResult>('POST', '/ai/drift', body, signal),
  make: (body: MakeRequest, signal: AbortSignal) =>
    write<MakeResult>('POST', '/ai/make', body, signal),
  brief: (body: BriefRequest, signal: AbortSignal) =>
    write<ExplainResult>('POST', '/ai/brief', body, signal),
  call: (body: CallRequest, signal: AbortSignal) =>
    write<CallReply>('POST', '/ai/call', body, signal),
  async *chat(body: ChatRequest, signal: AbortSignal): AsyncGenerator<StreamEvent> {
    const response = await send(url('/ai/chat'), withBody('POST', body, signal));
    if (response.body) yield* readEvents(response.body);
  },
};

export const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
