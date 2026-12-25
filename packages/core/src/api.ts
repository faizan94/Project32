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
 * GET    /map                          -> MapDoc (the files on disk, no overlay)
 * GET    /file?path=                   -> FileContent (as it is on disk)
 * GET    /overlay                      -> Overlay
 * PUT    /overlay            Overlay   -> Overlay
 * GET    /reviews                      -> ReviewSummary[]
 * POST   /reviews            NewReview -> ReviewState
 * GET    /reviews/:id                  -> ReviewState
 * PATCH  /reviews/:id        ReviewEdit -> ReviewState
 * DELETE /reviews/:id                  -> { ok: true }
 * POST   /reviews/:id/approval ApprovalRequest -> ReviewState
 * DELETE /reviews/:id/approval         -> ReviewState (reopens the review)
 * POST   /reviews/:id/base   BaseRequest -> ReviewState (answers ReviewState.baseMoved)
 * POST   /reviews/:id/points           -> ReviewState (starts without AI)
 * GET    /reviews/:id/points/:pointId  -> PointEvidence
 * PATCH  /reviews/:id/points/:pointId  PointEdit -> ReviewState
 * PUT    /reviews/:id/points/:pointId/decision DecisionRequest -> ReviewState
 * PATCH  /reviews/:id/examples/:exampleId ExampleEdit -> ReviewState
 * DELETE /reviews/:id/examples/:exampleId/expected -> ReviewState, back to the first answer
 * POST   /reviews/:id/runs   RunsRequest -> ReviewState
 * GET    /reviews/:id/record           -> { markdown: string } (the approval record)
 * GET    /reviews/:id/diff             -> MapDiff
 * GET    /reviews/:id/patch?path=      -> FilePatch
 * POST   /pull-requests      { number } -> PullRequestRefs (fetches a GitHub pull request from origin)
 * GET    /models                       -> ModelList
 * POST   /ai/call            CallRequest -> text/event-stream of StreamEvent, with one 'action'
 * POST   /ai/points          DraftRequest -> ReviewState
 * POST   /ai/examples        ExamplesRequest -> ReviewState
 * POST   /ai/parts           { model? } -> PartsDraft
 *
 * Errors are JSON: ApiError, with a 4xx or 5xx status.
 */
import type { ModelInfo } from './plugins.ts';
import type { FileChange } from './change.ts';
import type { Part } from './parts.ts';
import type {
  ChangePoint,
  CheckChange,
  EvidencePart,
  Example,
  Outcome,
  PointVerdict,
  Standing,
  Value,
} from './points.ts';
import type { Review } from './review.ts';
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
  text: string;
  language: string;
  missing: boolean;
}

export interface FilePatch {
  path: string;
  /**
   * The fingerprint of exactly this text, the same kind as in ReviewState.
   */
  fingerprint: string;
  oldPath?: string;
  before: string;
  after: string;
  language: string;
  binary: boolean;
  /** Set when the text does not tell the whole story: a mode change, line endings, a locked file. */
  note?: string;
  /** The change may hold more than this text shows. Say so before the person decides. */
  inexact?: boolean;
  /** The content cannot be shown, so it cannot be accepted. `note` says why: locked, no access, a dirty submodule. */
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
  /** The review file is in the repo. Who decided and signed cannot be checked on this computer. */
  fromGit?: true;
  /** Parts of the product the change touches. Missing when it cannot be read. */
  partIds?: string[];
  /** The review is closed and the code has changed since. */
  movedOn?: true;
}

export interface ReviewState {
  /** Its points are the ones that count for the change as it is now. */
  review: Review;
  /** Hash of the base commit and all fingerprints: this exact code. */
  version: string;
  /** What a decision on each point rests on now, by point id. */
  evidence: Record<string, string>;
  /** By example id. */
  outcomes: Record<string, Outcome>;
  /** Ids of points that touch a part the person marked as risky. */
  needsEngineer: string[];
  /** Ids of points whose sentence the AI wrote about other code than there is now. */
  outOfDate: string[];
  /** For each point whose decision no longer counts: what changed since. Empty when not known. */
  reopened: Record<string, EvidencePart[]>;
  standing: Standing;
  /** What the map of the head does not show, in words. '' when all was read. */
  gaps: string;
  /** Hash of each changed file's change as it is now. */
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
  /** Why the reader knows nothing about its content, as a sentence. Then importedBy is missing. */
  unread?: string;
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
  /** On the `check` point: what happened to each file of existing checks. */
  checks?: CheckFile[];
}
/** One file of existing checks in a change. Read from the change itself, never by AI. */
export interface CheckFile {
  path: string;
  change: CheckChange;
  /** Names of the checks that were taken out, as written in the file. */
  gone: string[];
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
export interface ExamplesRequest extends DraftRequest {
  /** Only for this point, on top of the examples that are there. Missing: for the whole change. */
  pointId?: string;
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

/**
 * The base commit to go on with: `to` from ReviewState.baseMoved to follow the base branch, or
 * `from` to stay with this one for good. A decision stops counting where the change is different.
 */
export interface BaseRequest {
  sha: string;
}

export interface ApprovalRequest {
  verdict: 'approved' | 'rejected';
  /** ReviewState.version the person looked at. The server answers 409 when it is another one now. */
  version: string;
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

export type StreamEvent =
  | { type: 'text'; text: string }
  /** Only in a call: what the screen should do, sent after the last words. */
  | ({ type: 'action' } & CallAction)
  | { type: 'done' }
  | { type: 'error'; message: string };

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
