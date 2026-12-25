import type { ReviewState } from './api.ts';
import { ownValue } from './by-path.ts';
import { EMPTY, WORKTREE, type FileChange, type RefInfo } from './change.ts';
import { partOf, type Part } from './parts.ts';
import {
  REPLACED,
  hasTwoAnswers,
  pointOrder,
  pointText,
  type ChangePoint,
  type Decision,
  type Example,
  type Outcome,
  type Value,
} from './points.ts';
import { reviewState, type Approval, type Review } from './review.ts';
import { RESULT_WORDS, STATE_WORDS, VERDICT_WORDS, counted, doubtWord } from './words.ts';

/** A commit id cut to ten characters. Any words after it are kept. */
const short = (sha: string): string => sha.replace(/^[0-9a-f]{40}/, (full) => full.slice(0, 10));

const point = (ref: RefInfo): string =>
  ref.sha === WORKTREE
    ? 'the files on disk'
    : ref.ref === ref.sha
      ? short(ref.sha)
      : `${ref.ref} (${short(ref.sha)})`;

/** Text on one line, so a name or comment can never add a line of its own to the record. */
const oneLine = (text: string): string => text.replace(/[\r\n\u2028\u2029]+/g, ' ');
const cell = (text: string): string => oneLine(text).replace(/\\/g, '\\\\').replace(/\|/g, '\\|');

/** The base and head of a closed review, in full, so anyone can find them in git. */
function decidedOn({ baseSha, headSha }: Approval): string[] {
  return [`- Base commit: ${baseSha}`, `- Head commit: ${headSha}`];
}

const shown = (value: Value | undefined): string =>
  value === undefined ? '-' : cell(JSON.stringify(value));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "25 Dec 2026, 00:38 UTC". The same on every computer, so the record never differs by place. */
function plainTime(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return oneLine(iso);
  const two = (n: number): string => `${n}`.padStart(2, '0');
  return `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}, ${two(at.getUTCHours())}:${two(at.getUTCMinutes())} UTC`;
}

/** Who wrote the code under review. Not the person who signs. git knows it for commits only. */
function writers(review: Review, madeBy: string[] = []): string {
  const names = madeBy.map(oneLine).join(', ');
  if (review.head.ref !== WORKTREE) return names || 'not known';
  return `${names ? `${names}, and ` : ''}files on disk, not committed`;
}

function decisionWords(decision: Decision | undefined, stale = false): string {
  if (!decision) return 'none yet';
  const { verdict, by, at, note } = decision;
  const old = stale ? ' The code, a result or the intent changed since, so it does not count.' : '';
  return `${VERDICT_WORDS[verdict]}, by ${oneLine(by) || 'unknown'} on ${plainTime(at)}.${note ? ` Note: ${oneLine(note)}` : ''}${old}`;
}

function askedWords({ by, kind, label }: ChangePoint): string {
  if (label) return `${label.kind === 'asked' ? 'yes' : 'no'}, the person's label`;
  if (by === 'tool') return 'not known';
  return `AI guess: ${kind === 'extra' ? 'no' : 'yes'}`;
}

function fileWords(path: string, files: FileChange[]): string {
  const file = files.find((item) => item.path === path);
  if (!file) return oneLine(path);
  const from = file.oldPath === undefined ? '' : `, from ${oneLine(file.oldPath)}`;
  return `${oneLine(path)} (${file.status}${from}, +${file.additions} -${file.deletions})`;
}

/** Titles of the parts a point touches that the person marked as risky. */
function riskyTitles({ files }: ChangePoint, changes: FileChange[], parts: Part[]): string {
  const paths = changes
    .filter((file) => files.includes(file.path))
    .flatMap(({ path, oldPath }) => (oldPath === undefined ? [path] : [path, oldPath]));
  const titles = paths.flatMap((path) => {
    const part = partOf(parts, path);
    return part?.risky && part.by === 'person' ? [oneLine(part.title)] : [];
  });
  return [...new Set(titles)].join(', ') || 'a risky part';
}

function exampleRow(example: Example, { result, expected, base, head }: Outcome): string {
  const side = (run: typeof head): string =>
    run?.problem === undefined ? shown(run?.actual) : `stopped: ${cell(run.problem)}`;
  const two = hasTwoAnswers(example);
  const right = two ? `${shown(example.expected)} or ${shown(example.blind)}` : shown(expected);
  const setBy = example.sameAsBefore
    ? 'the old code'
    : example.by === 'person'
      ? 'the person'
      : 'AI guess';
  const what = cell([example.given, example.measure].filter(Boolean).join(': '));
  return `| ${what} | ${right} | ${side(base)} | ${side(head)} | ${RESULT_WORDS[result]} | ${setBy} |`;
}

/** The approval record as a document the person can keep or share. */
export function reviewRecord(
  state: ReviewState,
  files: FileChange[],
  parts: Part[],
  madeBy?: string[],
): string {
  const { review, fingerprints, standing, outcomes, needsEngineer, gaps } = state;
  const { approval, examples = [] } = review;
  const points = pointOrder(review.points ?? [], examples, outcomes, needsEngineer);
  const tried = (example: Example): Outcome =>
    ownValue(outcomes, example.id) ?? { result: 'not tried', why: 'Not run on this version.' };
  // In the order of `files`, which is the order to read them in.
  const list = (paths: string[]): string =>
    [...new Set([...files.map((file) => file.path), ...paths])]
      .filter((path) => paths.includes(path))
      .map((path) => fileWords(path, files))
      .join('; ') || 'none';
  const out: string[] = [];

  // The approval has the last word on what head was. On disk it is still the files on disk.
  const head =
    approval && review.head.sha !== WORKTREE
      ? { ref: review.head.ref, sha: approval.headSha }
      : review.head;
  out.push(
    `# Review record: ${oneLine(review.title)}`,
    '',
    `- State: ${STATE_WORDS[reviewState(review)]}`,
  );
  out.push(
    review.base.ref === EMPTY
      ? `- Reviewed: everything in ${point(head)}`
      : `- Compared: ${point(review.base)} to ${point(head)}`,
  );
  out.push(`- Started by ${review.author || 'unknown'} on ${plainTime(review.createdAt)}`);
  if (approval) {
    const verb = approval.verdict === 'approved' ? 'Signed off' : 'Finished as needs changes';
    out.push(
      `- ${verb} by ${approval.by || 'unknown'} on ${plainTime(approval.at)}`,
      ...decidedOn(approval),
    );
    if (approval.note) out.push(`- Note: ${oneLine(approval.note)}`);
  }
  out.push(`- Code written by: ${writers(review, madeBy)}`);
  if (review.points) {
    const { total, accepted, sentBack, engineer, open, passed, failed, notTried } = standing;
    out.push(
      `- Points: ${total}. Accepted ${accepted}, needs changes ${sentBack}, needs an engineer ${engineer}, open ${open.length}. ` +
        `Examples: ${passed} passed, ${failed} failed, ${notTried} did not run. ` +
        `Changed files in no point: ${standing.notCovered.length}.`,
    );
  } else {
    out.push('- Points: none were made');
  }
  out.push('', '## Intent', '', review.intent || '(none given)');

  const decided = (item: ChangePoint): string =>
    decisionWords(item.decision, standing.stale.includes(item.id));
  if (points.length > 0) out.push('', '## Points');
  for (const [i, item] of points.entries()) {
    out.push('', `### ${i + 1}. ${oneLine(pointText(item))}`, '');
    out.push(`- Decision: ${decided(item)}`);
    if (item.was)
      out.push(
        `- Before the AI read the change again: ${oneLine(item.was.text)} Decision then: ${decisionWords(item.was.decision)}`,
      );
    out.push(`- Asked for: ${askedWords(item)}`);
    if (needsEngineer.includes(item.id))
      out.push(
        `- Needs an engineer: touches ${riskyTitles(item, files, parts)}. No engineer was checked: the tool does not know who is one yet.`,
      );
    if (item.worry) out.push(`- ${doubtWord(item)} (AI guess): ${oneLine(item.worry)}`);
    if (item.breaks) out.push(`- May break what was asked: ${oneLine(item.breaks)}`);
    out.push(`- Files: ${list(item.files)}`);
    if (item.partlyRead?.length) out.push(`- Read in part by the AI: ${list(item.partlyRead)}`);
    const own = examples.filter((example) => example.pointId === item.id);
    if (own.length > 0)
      out.push(
        '',
        '| Example, written by the AI | Should be | Before | Now | Result | "Should be" set by |',
        '|---|---|---|---|---|---|',
        ...own.map((example) => exampleRow(example, tried(example))),
      );
  }

  out.push('', '## Not checked', '');
  // An old verdict was only possible with the code on screen.
  const wasOpened = (path: string): boolean =>
    [
      ownValue(review.served?.files ?? {}, path),
      ownValue(review.files, path)?.fingerprint,
    ].includes(ownValue(fingerprints, path) ?? '');
  const opened = files.filter(({ path }) => wasOpened(path)).length;
  const known = new Map(points.map((item) => [item.id, oneLine(pointText(item))]));
  const skipped = [
    ...points
      .filter((item) => standing.unchecked.includes(item.id))
      .map((item) => `No example gave a result: ${oneLine(pointText(item))}`),
    ...examples
      .filter((example) => known.has(example.pointId) && tried(example).result === 'not tried')
      .map(
        (example) =>
          `Did not run: ${oneLine([example.given, example.measure].filter(Boolean).join(': '))}. ${oneLine(tried(example).why)}`,
      ),
    ...(standing.notCovered.length > 0
      ? [`Changed files in no point: ${list(standing.notCovered)}`]
      : []),
    ...(review.points
      ? []
      : [
          `No points were made for ${counted(files.length, 'changed file')}: ${list(files.map((file) => file.path))}`,
        ]),
    ...(review.leftOut ?? []).map((line) => `Left out by the AI: ${oneLine(line)}`),
    ...(opened < files.length
      ? [
          opened === 0
            ? 'The code was not opened.'
            : `The code of ${opened} of ${counted(files.length, 'changed file')} was opened.`,
        ]
      : []),
    ...state.warnings.map(oneLine),
    ...(gaps ? [`Missing on the map: ${oneLine(gaps)}`] : []),
  ];
  out.push(
    ...(skipped.length > 0
      ? skipped.map((line) => `- ${line}`)
      : ['The tool has nothing to list here. That does not mean all was checked.']),
  );

  const worries = [
    ...points
      .filter((item) => item.worry)
      .map(
        (item) =>
          `- ${doubtWord(item)}: ${oneLine(item.worry)} Point: ${oneLine(pointText(item))} Decision: ${decided(item)}`,
      ),
    ...review.log
      .filter((event) => event.type === 'points' && event.detail?.startsWith(REPLACED))
      .map(
        (event) =>
          `- Doubt: ${oneLine(event.detail?.slice(REPLACED.length) ?? '')} The AI read the change again and replaced this point on ${plainTime(event.at)}.`,
      ),
  ];
  if (worries.length > 0) out.push('', '## Doubts of the AI', '', ...worries);

  const gone = (review.gone ?? []).map(
    (item) => `- ${oneLine(item.text)} Decision then: ${decisionWords(item.decision)}`,
  );
  if (gone.length > 0) out.push('', '## Decided, and no longer in the change', '', ...gone);

  const judged = files.flatMap((file) => {
    const verdict = ownValue(review.files, file.path);
    if (!verdict) return [];
    const word =
      verdict.fingerprint === ownValue(fingerprints, file.path) ? verdict.verdict : 'stale';
    return [
      `| ${cell(file.path)} | ${file.status} +${file.additions} -${file.deletions} | ${word} | ${cell(verdict.comment)} |`,
    ];
  });
  if (judged.length > 0)
    out.push(
      '',
      '## Earlier verdicts by file',
      '',
      '| File | Change | Verdict | Comment |',
      '|---|---|---|---|',
      ...judged,
    );

  out.push('', '## Log', '');
  for (const event of review.log) {
    const about = oneLine([event.target, event.detail].filter(Boolean).join(': '));
    out.push(
      `- ${plainTime(event.at)} ${event.by || 'unknown'} ${event.type}${about ? ' ' + about : ''}`,
    );
  }
  return out.join('\n') + '\n';
}
