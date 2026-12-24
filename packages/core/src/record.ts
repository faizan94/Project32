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
  type Example,
  type Outcome,
  type Value,
} from './points.ts';
import { reviewState, type Approval, type Review } from './review.ts';
import { counted } from './words.ts';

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

/** Who wrote the code under review. Not the person who signs. git knows it for commits only. */
function writers(review: Review, madeBy: string[] = []): string {
  const names = madeBy.map(oneLine).join(', ');
  if (review.head.ref !== WORKTREE) return names || 'not known';
  return `${names ? `${names}, and ` : ''}files on disk, not committed`;
}

function decisionWords({ decision }: ChangePoint, stale: boolean): string {
  if (!decision) return 'none yet';
  const { verdict, by, at, note } = decision;
  const word = verdict === 'engineer' ? 'needs an engineer, said' : `${verdict} by`;
  const old = stale ? ' The code, a result or the intent changed since, so it does not count.' : '';
  return `${word} ${oneLine(by) || 'unknown'} on ${at}.${note ? ` Note: ${oneLine(note)}` : ''}${old}`;
}

function askedWords({ by, kind, label }: ChangePoint): string {
  if (label) return `${label.kind === 'asked' ? 'yes' : 'no, extra'}, the person's label`;
  if (by === 'tool') return 'not known';
  return `AI guess: ${kind === 'extra' ? 'extra' : 'yes'}`;
}

function fileWords(path: string, files: FileChange[]): string {
  const file = files.find((item) => item.path === path);
  if (!file) return oneLine(path);
  const from = file.oldPath === undefined ? '' : `, from ${oneLine(file.oldPath)}`;
  return `${oneLine(path)} (${file.status}${from}, +${file.additions} -${file.deletions})`;
}

/** Titles of the risky parts a point touches. */
function riskyTitles({ files }: ChangePoint, changes: FileChange[], parts: Part[]): string {
  const paths = changes
    .filter((file) => files.includes(file.path))
    .flatMap(({ path, oldPath }) => (oldPath === undefined ? [path] : [path, oldPath]));
  const titles = paths.flatMap((path) => {
    const part = partOf(parts, path);
    return part?.risky ? [oneLine(part.title)] : [];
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
  return `| ${what} | ${right} | ${side(base)} | ${side(head)} | ${result} | ${setBy} |`;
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
  out.push(`# Review record: ${oneLine(review.title)}`, '', `- State: ${reviewState(review)}`);
  out.push(
    review.base.ref === EMPTY
      ? `- Reviewed: everything in ${point(head)}`
      : `- Compared: ${point(review.base)} to ${point(head)}`,
  );
  out.push(`- Started by ${review.author || 'unknown'} on ${review.createdAt}`);
  if (approval) {
    const verb = approval.verdict === 'approved' ? 'Signed' : 'Sent back';
    out.push(`- ${verb} by ${approval.by || 'unknown'} on ${approval.at}`, ...decidedOn(approval));
    if (approval.note) out.push(`- Note: ${oneLine(approval.note)}`);
  }
  out.push(`- Code written by: ${writers(review, madeBy)}`);
  if (review.points) {
    const { total, accepted, sentBack, engineer, open, passed, failed, notTried } = standing;
    out.push(
      `- Points: ${total}. Accepted ${accepted}, sent back ${sentBack}, waiting for an engineer ${engineer}, open ${open.length}. ` +
        `Examples: ${passed} passed, ${failed} failed, ${notTried} not tried. ` +
        `Files no point speaks about: ${standing.notCovered.length}.`,
    );
  } else {
    out.push('- Points: none were made');
  }
  out.push('', '## Intent', '', review.intent || '(none given)');

  if (points.length > 0) out.push('', '## Points');
  for (const [i, item] of points.entries()) {
    out.push('', `### ${i + 1}. ${oneLine(pointText(item))}`, '');
    out.push(`- Decision: ${decisionWords(item, standing.stale.includes(item.id))}`);
    out.push(`- Asked for: ${askedWords(item)}`);
    if (needsEngineer.includes(item.id))
      out.push(
        `- Needs engineer: touches ${riskyTitles(item, files, parts)}. No engineer was checked: the tool does not know who is one yet.`,
      );
    if (item.worry) out.push(`- AI guess of what may be wrong: ${oneLine(item.worry)}`);
    out.push(`- Files: ${list(item.files)}`);
    if (item.partlyRead?.length) out.push(`- Read in part by the AI: ${list(item.partlyRead)}`);
    const own = examples.filter((example) => example.pointId === item.id);
    if (own.length > 0)
      out.push(
        '',
        '| Example, written by the AI | Right | Before | Now | Result | Right value set by |',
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
  const unopened = files.map(({ path }) => path).filter((path) => !wasOpened(path));
  const known = new Map(points.map((item) => [item.id, oneLine(pointText(item))]));
  const skipped = [
    ...points
      .filter((item) => standing.unchecked.includes(item.id))
      .map((item) => `No tried example: ${oneLine(pointText(item))}`),
    ...examples
      .filter((example) => known.has(example.pointId) && tried(example).result === 'not tried')
      .map(
        (example) =>
          `Not tried: ${oneLine([example.given, example.measure].filter(Boolean).join(': '))}. ${oneLine(tried(example).why)}`,
      ),
    ...(standing.notCovered.length > 0
      ? [`Files no point speaks about: ${list(standing.notCovered)}`]
      : []),
    ...(review.points
      ? []
      : [
          `No points were made for ${counted(files.length, 'changed file')}: ${list(files.map((file) => file.path))}`,
        ]),
    ...(unopened.length > 0 ? [`Code not opened: ${list(unopened)}`] : []),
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
          `- AI guess: ${oneLine(item.worry)} Point: ${oneLine(pointText(item))} Decision: ${decisionWords(item, standing.stale.includes(item.id))}`,
      ),
    ...review.log
      .filter((event) => event.type === 'points' && event.detail?.startsWith(REPLACED))
      .map(
        (event) =>
          `- AI guess: ${oneLine(event.detail?.slice(REPLACED.length) ?? '')} A new draft replaced this point on ${event.at}.`,
      ),
  ];
  if (worries.length > 0) out.push('', '## AI findings', '', ...worries);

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
    out.push(`- ${event.at} ${event.by || 'unknown'} ${event.type}${about ? ' ' + about : ''}`);
  }
  return out.join('\n') + '\n';
}
