/**
 * The contract between the local server and the UI. All routes live under /api.
 *
 * GET    /project                      -> ProjectInfo
 * GET    /refs                         -> RefList
 * POST   /snapshots          { note? }  -> RefList (plain folders only)
 * GET    /map?ref=                     -> MapDoc (read map, no overlay)
 * GET    /file?path=&ref=              -> FileContent
 * GET    /diff?base=&head=             -> MapDiff
 * GET    /patch?base=&head=&path=      -> FilePatch
 * GET    /overlay                      -> Overlay
 * PUT    /overlay            Overlay   -> Overlay
 * GET    /reviews                      -> ReviewSummary[]
 * POST   /reviews            NewReview -> ReviewState
 * GET    /reviews/:id                  -> ReviewState
 * PATCH  /reviews/:id        ReviewEdit -> ReviewState
 * DELETE /reviews/:id                  -> { ok: true }
 * PUT    /reviews/:id/files  VerdictRequest -> ReviewState
 * POST   /reviews/:id/events SeenRequest -> ReviewState
 * POST   /reviews/:id/approval ApprovalRequest -> ReviewState
 * DELETE /reviews/:id/approval         -> ReviewState (reopens the review)
 * GET    /reviews/:id/record           -> { markdown: string } (the approval record)
 * GET    /reviews/:id/diff             -> MapDiff (use this, not /diff, while in a review)
 * GET    /reviews/:id/patch?path=      -> FilePatch
 * POST   /pull-requests      { number } -> PullRequestRefs (fetches a GitHub pull request from origin)
 * GET    /models                       -> ModelList
 * POST   /ai/explain         ExplainRequest -> ExplainResult
 * POST   /ai/chat            ChatRequest -> text/event-stream of StreamEvent
 * POST   /ai/drift           DriftRequest -> DriftResult
 * POST   /ai/make            MakeRequest -> MakeResult
 * POST   /ai/brief           BriefRequest -> ExplainResult
 * POST   /ai/call            CallRequest -> CallReply
 *
 * Errors are JSON: ApiError, with a 4xx or 5xx status.
 */
import type { ModelInfo } from './plugins.ts';
import type { Review, ReviewProgress } from './review.ts';

export interface ApiError {
  error: string;
}

export interface ProjectInfo {
  name: string;
  root: string;
  /** True when the folder is not a git repo. The tool then keeps its own snapshots in .p32. */
  plainFolder: boolean;
  /** Current branch, or '' when not on one. */
  branch: string;
  headSha: string;
  /** True when files on disk differ from the last commit. */
  dirty: boolean;
  /** Name used in the approval record. Comes from git config. */
  user: string;
}

export interface RefList {
  branches: { name: string; sha: string; current: boolean; remote: boolean }[];
  commits: { sha: string; subject: string; author: string; date: string }[];
  /** Best guess for what to compare against, such as 'main'. */
  defaultBase: string;
}

export interface FileContent {
  path: string;
  ref: string;
  text: string;
  language: string;
  missing: boolean;
}

export interface FilePatch {
  path: string;
  oldPath?: string;
  before: string;
  after: string;
  language: string;
  binary: boolean;
  /** Set when there is no text to compare, such as a mode change or a link. */
  note?: string;
}

export interface ReviewSummary {
  id: string;
  title: string;
  base: string;
  head: string;
  createdAt: string;
  state: 'open' | 'approved' | 'rejected';
}

export interface ReviewState {
  review: Review;
  progress: ReviewProgress;
  /** Hash of each changed file's change as it is now. Send these back with a verdict. */
  fingerprints: Record<string, string>;
  /** True when the review is closed and the code has changed since. */
  movedOn: boolean;
  /** The readable copy of this review, kept up to date. Relative to the project folder. */
  recordPath: string;
}

export interface NewReview {
  title: string;
  intent: string;
  /** Branch, tag or commit. EMPTY reviews everything in head, not a comparison. */
  base: string;
  /** Branch, tag, commit, or 'WORKTREE' for files on disk. */
  head: string;
}

export interface ReviewEdit {
  title?: string;
  intent?: string;
}

export interface VerdictRequest {
  /** File paths. Pass every changed file under a box to settle the whole box. */
  paths: string[];
  /** null clears the verdict. */
  verdict: 'ok' | 'concern' | null;
  comment?: string;
  /**
   * The fingerprints the person's screen was showing, from ReviewState, for each path.
   * Needed unless verdict is null. If the code changed since, the server answers 409.
   */
  fingerprints?: Record<string, string>;
}

/** Records that the person opened a box or file during the review. */
export interface SeenRequest {
  target: string;
}

export interface ApprovalRequest {
  verdict: 'approved' | 'rejected';
  note: string;
}

/** Pass base and headRef to POST /reviews to review the pull request. */
export interface PullRequestRefs {
  base: string;
  head: string;
  headRef: string;
}

export interface ModelList {
  models: ModelInfo[];
  defaultModel: string;
  /** False when the worker cannot run, with the reason. */
  available: boolean;
  reason?: string;
}

export interface ExplainRequest {
  boxId: string;
  /** explain: what it does. challenge: risks and questions to ask. */
  mode: 'explain' | 'challenge';
  ref?: string;
  /** When set, the answer is about the change under review, not the whole box. */
  reviewId?: string;
  model?: string;
  /** Skip the saved answer and ask again. */
  fresh?: boolean;
}

export interface ExplainResult {
  markdown: string;
  model: string;
  /** True when the answer came from disk because the code did not change. */
  cached: boolean;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface ChatRequest {
  boxId: string;
  messages: ChatMessage[];
  ref?: string;
  reviewId?: string;
  model?: string;
}

export type StreamEvent =
  { type: 'text'; text: string } | { type: 'done' } | { type: 'error'; message: string };

export interface DriftRequest {
  reviewId: string;
  model?: string;
  fresh?: boolean;
}

export interface DriftFinding {
  path: string;
  /** fits: matches the intent. beyond: does more or something else. unclear: cannot tell. */
  fit: 'fits' | 'beyond' | 'unclear';
  why: string;
  /** A question the person should answer before approving. Empty when none. */
  question: string;
}

export interface DriftResult {
  summary: string;
  findings: DriftFinding[];
  model: string;
  cached: boolean;
}

export interface MakeRequest {
  boxId: string;
  kind: 'doc' | 'slides' | 'task';
  ref?: string;
  model?: string;
}

export interface MakeResult {
  markdown: string;
  /** Repo relative path where it was saved. */
  savedTo: string;
  model: string;
}

/** A short guide to a whole review: what changed, where to start, what to check. */
export interface BriefRequest {
  reviewId: string;
  model?: string;
  fresh?: boolean;
}

/** One spoken turn in call mode. */
export interface CallRequest {
  /** What the person said. */
  text: string;
  /** Earlier turns of this call, oldest first. */
  history: { role: 'user' | 'assistant'; text: string }[];
  /** The box that is open, if any. */
  boxId?: string;
  reviewId?: string;
  /** What the UI can do right now. The answer may pick one. */
  commands: { id: string; title: string }[];
  model?: string;
}

export interface CallReply {
  /** Said out loud. One to three plain sentences. */
  say: string;
  /** A command from the request to run, or ''. */
  commandId: string;
  /** A box to open, or ''. */
  boxId: string;
}
