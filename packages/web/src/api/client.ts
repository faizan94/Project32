import type {
  ApiError,
  ApprovalRequest,
  BaseRequest,
  BriefRequest,
  CallRequest,
  ChatRequest,
  DecisionRequest,
  DescribeRequest,
  DescribeResult,
  DraftRequest,
  DriftRequest,
  DriftResult,
  ExampleEdit,
  ExplainRequest,
  ExplainResult,
  FetchResult,
  FileContent,
  FilePatch,
  MakeRequest,
  MakeResult,
  MapDiff,
  MapDoc,
  ModelList,
  NewReview,
  Overlay,
  OpenProjectRequest,
  PartsDraft,
  PointEdit,
  PointEvidence,
  ProjectInfo,
  ProjectList,
  PullRequestRefs,
  RefList,
  ReviewEdit,
  ReviewState,
  ReviewSummary,
  RunsRequest,
  SeenRequest,
  StreamEvent,
  VerdictRequest,
} from '@p32/core';
import { PROJECT_HEADER } from '@p32/core';
import { readEvents } from './sse.ts';

/** An answer of the server that says no. The status tells what kind of no. */
export class ServerError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type Params = Record<string, string | undefined>;

function url(path: string, params: Params = {}): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params))
    if (value !== undefined) query.set(name, value);
  return `/api${path}${query.size > 0 ? `?${query}` : ''}`;
}

const isApiError = (body: unknown): body is ApiError =>
  typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string';

let folder: string | null = null;

/** Sends a request. A failed one throws with the text the server gave. */
async function send(path: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    const headers = new Headers(init.headers);
    if (folder) headers.set(PROJECT_HEADER, folder);
    response = await fetch(path, { ...init, headers });
    // The folder this page was loaded for. It never changes while the page lives.
    folder ??= response.headers.get(PROJECT_HEADER);
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new Error('The local server does not answer. Is it running?', { cause: error });
  }
  if (response.ok) return response;
  const body: unknown = await response.json().catch(() => null);
  throw new ServerError(
    isApiError(body) ? body.error : `The server answered with status ${response.status}.`,
    response.status,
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

/** Sends a question and gives the answer in pieces. Throws when it stops before it is done. */
async function* ask(path: string, body: unknown, signal: AbortSignal): AsyncGenerator<StreamEvent> {
  const response = await send(url(path), withBody('POST', body, signal));
  let isWhole = false;
  if (response.body) {
    for await (const event of readEvents(response.body)) {
      if (event.type === 'done' || event.type === 'error') isWhole = true;
      yield event;
    }
  }
  if (!isWhole) throw new Error('The answer was cut off. Ask again.');
}

const review = (id: string): string => `/reviews/${encodeURIComponent(id)}`;
const point = (id: string, pointId: string): string =>
  `${review(id)}/points/${encodeURIComponent(pointId)}`;

/** One function for every route in core/api.ts. */
export const api = {
  project: () => get<ProjectInfo>('/project'),
  projects: () => get<ProjectList>('/projects'),
  /** Answers when the person closes the system's folder window. null when nothing was chosen. */
  pickFolder: (signal: AbortSignal) =>
    write<{ path: string | null }>('POST', '/projects/pick', {}, signal),
  openProject: (body: OpenProjectRequest) => write<ProjectList>('POST', '/projects/open', body),
  refs: () => get<RefList>('/refs'),
  /** Uses the network. The server gives up after a minute. */
  fetchRefs: () => write<FetchResult>('POST', '/refs/fetch', {}),
  saveSnapshot: (note: string) => write<RefList>('POST', '/snapshots', { note }),
  map: (ref?: string) => get<MapDoc>('/map', { ref }),
  file: (path: string, ref?: string) => get<FileContent>('/file', { path, ref }),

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
  moveBase: (id: string, body: BaseRequest) =>
    write<ReviewState>('POST', `${review(id)}/base`, body),
  reopen: (id: string) => remove<ReviewState>(`${review(id)}/approval`),
  reviewDiff: (id: string) => get<MapDiff>(`${review(id)}/diff`),
  reviewPatch: (id: string, path: string) => get<FilePatch>(`${review(id)}/patch`, { path }),
  /** Starts without the AI: only the points the tool makes itself. */
  startPoints: (id: string) => write<ReviewState>('POST', `${review(id)}/points`, {}),
  /** The server takes a decision only on evidence that was read here. */
  evidence: (id: string, pointId: string) => get<PointEvidence>(point(id, pointId)),
  editPoint: (id: string, pointId: string, body: PointEdit) =>
    write<ReviewState>('PATCH', point(id, pointId), body),
  decide: (id: string, pointId: string, body: DecisionRequest) =>
    write<ReviewState>('PUT', `${point(id, pointId)}/decision`, body),
  editExample: (id: string, exampleId: string, body: ExampleEdit) =>
    write<ReviewState>('PATCH', `${review(id)}/examples/${encodeURIComponent(exampleId)}`, body),
  /** Runs code of the project. Only on the person's click. */
  runExamples: (id: string, body: RunsRequest, signal: AbortSignal) =>
    write<ReviewState>('POST', `${review(id)}/runs`, body, signal),
  record: (id: string) => get<{ markdown: string }>(`${review(id)}/record`),
  pullRequest: (number: number) => write<PullRequestRefs>('POST', '/pull-requests', { number }),

  models: () => get<ModelList>('/models'),
  draftPoints: (body: DraftRequest, signal: AbortSignal) =>
    write<ReviewState>('POST', '/ai/points', body, signal),
  draftExamples: (body: DraftRequest, signal: AbortSignal) =>
    write<ReviewState>('POST', '/ai/examples', body, signal),
  /** Not saved. The person corrects it first. */
  draftParts: (body: { model?: string }, signal: AbortSignal) =>
    write<PartsDraft>('POST', '/ai/parts', body, signal),
  explain: (body: ExplainRequest, signal: AbortSignal) =>
    write<ExplainResult>('POST', '/ai/explain', body, signal),
  drift: (body: DriftRequest, signal: AbortSignal) =>
    write<DriftResult>('POST', '/ai/drift', body, signal),
  make: (body: MakeRequest, signal: AbortSignal) =>
    write<MakeResult>('POST', '/ai/make', body, signal),
  brief: (body: BriefRequest, signal: AbortSignal) =>
    write<ExplainResult>('POST', '/ai/brief', body, signal),
  /** The guide made before for this exact change, or null. Never asks the AI. */
  savedBrief: (reviewId: string, signal: AbortSignal) =>
    write<ExplainResult | null>('POST', '/ai/brief', { reviewId, saved: true }, signal),
  describe: (body: DescribeRequest, signal: AbortSignal) =>
    write<DescribeResult>('POST', '/ai/describe', body, signal),
  call: (body: CallRequest, signal: AbortSignal) => ask('/ai/call', body, signal),
  chat: (body: ChatRequest, signal: AbortSignal) => ask('/ai/chat', body, signal),
};

export const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
