# What is built

Version 1 does one job: code review on a map, for the person who signs off.

## How it works

1. `pnpm p32 <folder>` starts a local server and opens the UI.
2. The code reader turns the folder into a map. Boxes are folders and files. Lines are imports.
3. The person starts a review. Either a comparison between two points (branch, commit, pull request, files on disk), or one point by itself, where every file counts as new.
4. The git reader says what changed. The map colors the boxes: new, changed, removed, moved.
5. The person opens each changed box, reads the code or the diff, asks the AI, and gives a verdict.
6. When every changed file is OK, they approve. The record is saved in the folder.

## Choosing a folder

The server can move to another project folder while it runs, picked in the system's folder window or typed as a path. The code does not have to be on GitHub. Folders opened before are kept in `~/.p32/recent.json`. When a folder cannot be opened, the old one stays open. A tab of a folder that was left is told to reload.

Branches can be fetched from every remote on a click. The refs say when that last happened, by any tool.

## Folders without git

A plain folder works the same way. The tool keeps its own snapshots in `.p32/history` and the folder never becomes a repo. A folder that a bigger repo ignores counts as plain too. A review compares the files now with a snapshot, or with nothing. Approving saves a snapshot, so the next review shows only what changed since. `node_modules` and anything in a `.gitignore` stay out. A repo inside the folder is read file by file. If the folder becomes a repo later, its old reviews still work.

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
- **No stale approval.** A verdict stores a hash of the change it was given on. If the change is different later, the verdict stops counting. A verdict for code that changed while the person was looking is refused. OK and Concern stay off until every changed part was scrolled into view.
- **The record is frozen.** An approved review keeps the commits and file list it was approved with. If the code moves on, the UI says so.
- **What is approved is what was seen.** An approval in a plain folder is refused when the snapshot differs from the verdicts. What cannot be read is listed with the reason and takes no OK: a locked file, a folder without access, a submodule with uncommitted changes.
- **The base stays put.** A review keeps comparing with the commit it was started with. When the base branch gives another one, approval waits until the person picks one. The choice and the files that left go into the log. The record holds the full base and head commit.
- **Nothing hidden in silence.** Edits git was told to ignore, renames in upper and lower case, long paths and names that are not UTF-8 are all listed. A repo inside a repo and a link to a folder give a warning. Text that may not show every change says so.
- **One server per folder.** A second start is refused with the address of the first.
- **One change at a time.** Changes to one review are queued, so parallel clicks never lose a verdict.

## Saved data

In `<project>/.p32`. Git ignores these files: they are one person's working files. To share reviews with a team, remove the `reviews/` line from `.p32/.gitignore`.

- `overlay.json`: titles, goals, lines, notes, decisions, box positions.
- `reviews/<id>.json`: one review with verdicts, the log of what was looked at, and the approval.
- `reviews/<id>.md`: the same review as a readable file. Rewritten on every change, so there is always a file to keep or send.
- `artifacts/`: documents made from a box.
- `cache/`: saved AI answers.
- `history/`: snapshots of a folder without git.

## AI

All AI calls go through the `Worker` contract. Each request gets the whole map in short, the box in full, saved notes, and the change under review.

- Explain and Challenge: short answers, saved by a hash of the question, so the same code gives the same answer.
- Brief: a guide to a whole review. What the change does, where to start, what to check, what to try by hand. Saved for the exact change, shown again when the review is opened, and its file names open the file.
- Chat: streamed.
- "Does it match the intent?": compares every changed file with the intent the person typed. Large changes are checked in batches.
- Make: a doc, slide outline or task from a box.
- Talk: one spoken turn. The answer is a short sentence to say, and at most one screen command and one box to open. It can never approve, reject or delete.

## UI

- Three floors: Business (goals the person types), Architecture (folders and how they use each other), Code (files). A goal links to the boxes that carry it out.
- Code floor: a small folder is a graph of its files. A bigger one shows a frame per subfolder with the changed and most used files, and says how many it leaves out. Lines show for the selected file. Files in frames cannot be dragged.
- The layout is picked by the shape of the window (wide, square, tall), so the same map in the same shape looks the same. Saved places win. When the layout fails or takes over 6 seconds, the boxes stand in plain rows and the map says so.
- "Describe these boxes" lets the AI write one line per box, marked as AI text. It never runs on its own and never replaces a line a person wrote.
- The Uses tab lists what a box uses and what uses it, in the whole project. A box shows how many of those files are not on the map.
- In a review, boxes that are neither changed nor next to a change fade. The legend explains lines and colors and turns the fading off.
- The project name opens any other folder on this computer: through the system's folder window, by its path, or from the recent ones. The command palette does the same. The same server moves to that folder and the page starts fresh. Edits are saved first, so none can land in the other project. Other tabs follow when they get the focus.
- A row with the first steps shows until the person closes it.
- Click a box to open it on the right: changes, code, explain, challenge, chat, notes and decisions, make.
- Drag between boxes to draw a line with a reason. Drag boxes to place them. Both are saved.
- Command palette on Ctrl+K reaches every action. A mic button fills text by voice where the browser supports it.
- Changed files are numbered in the order to read them: what others build on first, tests after their code. Every list in the UI and "Next file" follow it. After an OK or a Concern the next open file opens, with an undo. A checkbox above the list turns that off.
- A review of files on disk is read again every few seconds. A file that changed after its verdict is named, with a button to open it.
- In a plain folder, a new review starts from the last approval that still holds, not from a later snapshot.
- An OK carries the fingerprint that came with the diff on screen. A file that cannot be shown takes no OK, and the page says why. A text that may hide changes needs an extra tick first.
- When the base branch moved, the panel says so above the decision, with a button to compare with the new state. What the tool knows is missing from a review is listed there too.
- Start review: branches are listed by where they are, with the current one marked, and a filter when there are many. It says when they were last updated and gets new ones only when asked. Two sides that are the same commit cannot be compared. A note about a pull request is shown before the review starts.
- Talk: talk to the product instead of clicking. The code folder is still named `voice`. Hold Space or the button to talk, or keep the microphone open. While a talk is on, Space does not press buttons, Enter does. Simple commands ("open billing", "next file") run on the spot, anything else goes to the AI. Its words are shown and spoken sentence by sentence as they come, then it acts. Talking, typing or Stop ends the voice and the request. The bar says where the sound goes: on this device when the browser has the language installed, otherwise to its speech service. Without a microphone the same bar takes typing. A question during a talk never takes the focus. Only a click or "yes, confirm" accepts it. Any other line cancels it and is then handled as usual.
- The voice of a talk: the most natural one the browser has for the person's English, one on this device first when it is natural too. The person can pick another one and a speed. The bar says when the spoken text goes to Microsoft or Google. Paths, code names and ids are turned into words before they are spoken. The voice sits behind the `Voice` interface, so another engine can replace it.
- When reading the code again fails, a bar says the page may be old. An edit that could not be saved stays and is tried again.
- Text from the AI cannot load anything from other sites: images are not shown, and the server sends a content security policy.
- Boxes never overlap. Dropping a box saves the place of every box in that view.
- Each feature is one folder under `packages/web/src/features` and adds itself through `src/plugins`.

## Not verified yet

- A real GitHub pull request. Tested against a local remote only.
- Speech in and out in a talk. The test browser has no microphone, so talks were tested by typing. Nobody has judged by ear which voice sounds best: the order comes from the names of the voices.
- The UI in a normal browser window. It was tested in an embedded pane that draws slowly.
