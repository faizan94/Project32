# What is built

Version 1 does one job: code review on a map, for the person who signs off.

## How it works

1. `pnpm p32 <folder>` starts a local server and opens the UI.
2. The code reader turns the folder into a map. Boxes are folders and files. Lines are imports.
3. The person starts a review. Either a comparison between two points (branch, commit, pull request, files on disk), or one point by itself, where every file counts as new.
4. The git reader says what changed. The map colors the boxes: new, changed, removed, moved.
5. The person opens each changed box, reads the code or the diff, asks the AI, and gives a verdict.
6. When every changed file is OK, they approve. The record is saved in the folder.

## Folders without git

A plain folder works the same way. The tool keeps its own snapshots in `.p32/history` and the folder never becomes a repo. A review compares the files now with a snapshot, or with nothing. Approving saves a snapshot, so the next review shows only what changed since. `node_modules` and anything in a `.gitignore` stay out.

## Parts

| Package         | Job                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------- |
| `core`          | Contracts (map, overlay, review, plug-ins, API) and pure logic: views, map diff, review progress, the record. |
| `reader-code`   | Files to map. Folder based grouping, imports and symbols for JS and TS.                                       |
| `reader-git`    | Refs, files at a commit, exact changes between two points, pull request fetch.                                |
| `worker-claude` | Runs `claude -p` with the person's own login.                                                                 |
| `server`        | Local API, saved data, AI prompts, the `p32` command.                                                         |
| `web`           | The UI. One folder per feature.                                                                               |

## Rules the code keeps

- **Same code, same map.** Grouping uses only the folder tree and fixed limits (about 6 to 12 boxes per level). Ids come from paths.
- **Nothing missed.** Every file git reports is in the review, even files with no box. A moved file counts for both folders.
- **No stale approval.** A verdict stores a hash of the change it was given on. If the change is different later, the verdict stops counting. A verdict for code that changed while the person was looking is refused.
- **The record is frozen.** An approved review keeps the commits and file list it was approved with. If the code moves on, the UI says so.
- **One change at a time.** Changes to one review are queued, so parallel clicks never lose a verdict.

## Saved data

In `<project>/.p32`, meant to be committed:

- `overlay.json`: titles, goals, lines, notes, decisions, box positions.
- `reviews/<id>.json`: one review with verdicts, the log of what was looked at, and the approval.
- `reviews/<id>.md`: the same review as a readable file. Rewritten on every change, so there is always a file to keep or send.
- `artifacts/`: documents made from a box.
- `cache/`: saved AI answers. Ignored by git.
- `history/`: snapshots of a folder without git. Ignored by git.

## AI

All AI calls go through the `Worker` contract. Each request gets the whole map in short, the box in full, saved notes, and the change under review.

- Explain and Challenge: short answers, saved by a hash of the question, so the same code gives the same answer.
- Brief: a guide to a whole review. What the change does, where to start, what to check.
- Chat: streamed.
- Drift check: compares every changed file with the intent the person typed. Large changes are checked in batches.
- Make: a doc, slide outline or task from a box.
- Call: one spoken turn. The answer is a short sentence to say, and at most one screen command and one box to open. It can never approve, reject or delete.

## UI

- Three floors: Business (goals the person types), Architecture (folders), Code (files). A goal links to the boxes that carry it out.
- Click a box to open it on the right: changes, code, explain, challenge, chat, notes and decisions, make.
- Drag between boxes to draw a line with a reason. Drag boxes to place them. Both are saved.
- Command palette on Ctrl+K reaches every action. A mic button fills text by voice where the browser supports it.
- Call: talk instead of clicking. Simple commands ("open billing", "next file") run on the spot, anything else goes to the AI, and the answer is spoken. Without a microphone the same bar takes typing. Closing a review needs a click or "yes, confirm".
- Boxes never overlap. Dropping a box saves the place of every box in that view.
- Each feature is one folder under `packages/web/src/features` and adds itself through `src/plugins`.

## Not verified yet

- A real GitHub pull request. Tested against a local remote only.
- Speech in and out on a call. The test browser has no microphone, so calls were tested by typing.
- The UI in a normal browser window. It was tested in an embedded pane that draws slowly.
