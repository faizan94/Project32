/**
 * The contract between the local server and the UI. All routes live under /api.
 *
 * GET    /project                      -> ProjectInfo
 * GET    /projects                     -> ProjectList
 * POST   /projects/pick                -> { path: string | null } (shows the system folder dialog)
 * POST   /projects/open      OpenProjectRequest -> ProjectList (the server moves to that folder)
 * GET    /refs                         -> RefList
 * POST   /refs/fetch                   -> FetchResult (gets new branches; only on the person's click)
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
 * POST   /reviews/:id/base   BaseRequest -> ReviewState (answers ReviewState.baseMoved)
 * POST   /reviews/:id/points           -> ReviewState (starts without AI)
 * GET    /reviews/:id/points/:pointId  -> PointEvidence
 * PATCH  /reviews/:id/points/:pointId  PointEdit -> ReviewState
 * PUT    /reviews/:id/points/:pointId/decision DecisionRequest -> ReviewState
 * PATCH  /reviews/:id/examples/:exampleId ExampleEdit -> ReviewState
 * POST   /reviews/:id/runs   RunsRequest -> ReviewState
 * GET    /reviews/:id/record           -> { markdown: string } (the approval record)
 * GET    /reviews/:id/diff             -> MapDiff (use this, not /diff, while in a review)
 * GET    /reviews/:id/patch?path=      -> FilePatch
 * POST   /pull-requests      { number } -> PullRequestRefs (fetches a GitHub pull request from origin)
 * GET    /models                       -> ModelList
 * POST   /ai/explain         ExplainRequest -> ExplainResult
 * POST   /ai/chat            ChatRequest -> text/event-stream of StreamEvent
 * POST   /ai/drift           DriftRequest -> DriftResult
 * POST   /ai/make            MakeRequest -> MakeResult
 * POST   /ai/brief           BriefRequest -> ExplainResult, or null when only a saved one was asked for
 * POST   /ai/call            CallRequest -> text/event-stream of StreamEvent, with one 'action'
 * POST   /ai/describe        DescribeRequest -> DescribeResult
 * POST   /ai/points          DraftRequest -> ReviewState
 * POST   /ai/examples        DraftRequest -> ReviewState
 * POST   /ai/parts           { model? } -> PartsDraft
 *
 * Errors are JSON: ApiError, with a 4xx or 5xx status.
 */
import type { ModelInfo } from './plugins.ts';
import type { FileChange } from './change.ts';
import type { Part } from './parts.ts';
import type { ChangePoint, Example, Outcome, PointVerdict, Standing, Value } from './points.ts';
import type { Review, ReviewProgress } from './review.ts';
import { PRODUCT } from './product.ts';

export interface ApiError {
  error: string;
}

/**
 * Every answer names the open folder in this header, URI encoded. The page sends it back,
 * and is refused with 409 when the server has moved to another folder since.
 */
export const PROJECT_HEADER = `x-${PRODUCT.id}-project`;

/** A folder that was opened before on this computer. */
export interface RecentProject {
  root: string;
  name: string;
  openedAt: string;
}

export interface ProjectList {
  /** The folder that is open now. */
  current: string;
  /** Newest first, the open one included. */
  recent: RecentProject[];
}

export interface OpenProjectRequest {
  /** The full path of a folder on this computer. */
  path: string;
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
  /** When branches were last fetched, by this tool or any other. Missing when not known. */
  lastFetchedAt?: string;
}

export interface FetchResult extends RefList {
  fetchedAt: string;
  /** Set when some remotes worked and others did not. Says which and why. */
  problem?: string;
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
  /**
   * The fingerprint of exactly this text, the same kind as in ReviewState.
   * Send this one with a verdict: it is what the person really looked at.
   */
  fingerprint: string;
  oldPath?: string;
  before: string;
  after: string;
  language: string;
  binary: boolean;
  /** Set when the text does not tell the whole story: a mode change, line endings, a locked file. */
  note?: string;
  /** The change may hold more than this text shows. Say so before the person gives an OK. */
  inexact?: boolean;
  /** The content cannot be shown, so it takes no OK. `note` says why: locked, no access, a dirty submodule. */
  locked?: boolean;
}

export interface ReviewSummary {
  id: string;
  title: string;
  base: string;
  head: string;
  createdAt: string;
  state: 'open' | 'approved' | 'rejected';
  /** Missing when the change cannot be read. `problem` then says why. */
  standing?: Standing;
  problem?: string;
  /** Parts of the product the change touches. Missing when it cannot be read. */
  partIds?: string[];
}

export interface ReviewState {
  /** Its points are the ones that count for the change as it is now. */
  review: Review;
  progress: ReviewProgress;
  /** Hash of the base commit and all fingerprints: this exact code. */
  version: string;
  /** What a decision on each point rests on now, by point id. */
  evidence: Record<string, string>;
  /** By example id. */
  outcomes: Record<string, Outcome>;
  /** Ids of points that touch a risky part. */
  needsEngineer: string[];
  standing: Standing;
  /** What the map of the head does not show, in words. '' when all was read. */
  gaps: string;
  /** Hash of each changed file's change as it is now. Send these back with a verdict. */
  fingerprints: Record<string, string>;
  /** True when the review is closed and the code has changed since. */
  movedOn: boolean;
  /**
   * Set when the base branch would now give another base commit than the one this review shows.
   * The review keeps showing the change from `from`. It cannot be approved until the person
   * picks one of the two with POST /reviews/:id/base.
   */
  baseMoved?: { from: string; to: string };
  /** What the tool knows is there but not in this review, one sentence each. Always show these. */
  warnings: string[];
  /** The readable copy of this review, kept up to date. Relative to the project folder. */
  recordPath: string;
  /** Set when the review is saved but its readable copy could not be written. Says why. */
  recordProblem?: string;
}

export interface PointFile {
  path: string;
  status: FileChange['status'];
  /** Files that import it, in the head map. Missing: not known. Entry points have none either. */
  importedBy?: string[];
}
/** Everything to decide one point. Asking for it is what makes it "served". */
export interface PointEvidence {
  point: ChangePoint;
  /** Send this back with the decision. */
  evidence: string;
  files: PointFile[];
  examples: { example: Example; outcome: Outcome }[];
  /** Files whose patch must be served before an accept. Only for `rest` and `check`. */
  needsCode: string[];
}
export interface PointEdit {
  text?: string;
  /** null takes the label away. */
  label?: 'asked' | 'extra' | null;
}
export interface DecisionRequest {
  /** null takes the decision back. */
  verdict: PointVerdict | null;
  note: string;
  /** From PointEvidence. Needed unless verdict is null. */
  evidence?: string;
}
export interface ExampleEdit {
  /** What the person says is right. */
  expected: Value;
}
export interface RunsRequest {
  /** The person's click on "Run". Logged with their name. */
  agreed: true;
  /** Missing: all examples of the review. */
  exampleIds?: string[];
}
export interface DraftRequest {
  reviewId: string;
  model?: string;
}
export interface PartsDraft {
  /** Not saved. The person corrects them, then PUT /overlay saves them. */
  parts: Part[];
  model: string;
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

/**
 * The base commit to go on with: `to` from ReviewState.baseMoved to follow the base branch, or
 * `from` to stay with this one for good. Verdicts stay, but go stale where the change is different.
 */
export interface BaseRequest {
  sha: string;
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
  /** Set when the pull request needs a word of explanation, such as when it is already merged. */
  note?: string;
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
  | { type: 'text'; text: string }
  /** Only in a call: what the screen should do, sent after the last words. */
  | ({ type: 'action' } & CallAction)
  | { type: 'done' }
  | { type: 'error'; message: string };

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
  /** Only give a guide that was made before for this exact change. Never asks the AI. */
  saved?: boolean;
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
  /** The point that is open, if any. */
  pointId?: string;
  /**
   * What the UI can do right now. The answer may pick one. Mark a command `danger` when it
   * approves, rejects, reopens or deletes: the server never passes such a command on.
   */
  commands: { id: string; title: string; danger?: boolean }[];
  model?: string;
}

/** What a call answer asks the screen to do. The words come as 'text' events before it. */
export interface CallAction {
  /** A command from the request to run, or ''. */
  commandId: string;
  /** A box to open, or ''. */
  boxId: string;
}

/** One line per box in a view, written by the AI for the person to keep or change. */
export interface DescribeRequest {
  /** The box whose children are described. */
  viewId: string;
  model?: string;
}

export interface DescribeResult {
  /** By box id. Boxes the AI gave nothing for are left out. */
  summaries: Record<string, string>;
  model: string;
}
