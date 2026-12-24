# What is built

One job so far: deciding on a change, for the person who signs off and does not read code.

## How it works

1. `pnpm p32 <folder>` starts a local server and opens the UI.
2. The code reader turns the folder into a map. Boxes are folders and files. Lines are imports. On top stand the parts of the product, such as "Billing".
3. The person starts a change and writes what they wanted. A change is a comparison between two points (branch, commit, pull request, files on disk), or one point by itself, where every file counts as new.
4. The git reader says what changed: new, changed, removed, moved.
5. The AI says in at most seven points what the change does, and writes examples with real values. Without AI there is one point for all files.
6. When the person says yes, the examples run on the code before and after the change.
7. The person accepts each point, sends it back, or sends it to an engineer. Then they sign once. The record is saved in the folder.

## Choosing a folder

The server can move to another project folder while it runs, picked in the system's folder window or typed as a path. The code does not have to be on GitHub. Folders opened before are kept in `~/.p32/recent.json`. When a folder cannot be opened, the old one stays open. A tab of a folder that was left is told to reload.

Branches can be fetched from every remote on a click. The refs say when that last happened, by any tool.

## Folders without git

A plain folder works the same way. The tool keeps its own snapshots in `.p32/history` and the folder never becomes a repo. A folder that a bigger repo ignores counts as plain too. A review compares the files now with a snapshot, or with nothing. Signing saves a snapshot, so the next review shows only what changed since. `node_modules` and anything in a `.gitignore` stay out. A repo inside the folder is read file by file. If the folder becomes a repo later, its old reviews still work.

## Points, examples and runs

- A point is one sentence about behaviour, with the files it is about. It is what the person asked for, or extra. The AI only guesses which. The person's own answer sticks.
- The tool makes two points itself: one for checks that were changed or deleted, and one for files no other point speaks about.
- A new draft of the AI never changes a decision, a label or a point the person worked on.
- An example is one worked case under a point. Its script returns a value and never says if that is right. The right value comes from the AI, from the old code ("same as before") or from the person. A second AI call says what is right without seeing code. When the two differ, the person picks.
- Results are computed on every read: passed, failed or not tried. No route can set one. A run counts only for the exact version it ran on.
- Examples run in Node, in a separate copy of the code before and after, deleted afterwards. Files outside the copy, other programs and the network are closed off as far as Node can. That is not a sandbox, and the screen says so next to the button.

## Parts of the product

A part has a title, a summary and the folders and files it covers. The AI can draft the parts, and nothing is saved before the person keeps them. Until there are any, the top folders stand in. A part can be marked "needs an engineer", and points that touch it say so. Goals from older versions become parts when the file is read.

## Packages

| Package         | Job                                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `core`          | Contracts (map, overlay, review, points, plug-ins, API) and pure logic: views, map diff, what a review still needs, the record. |
| `reader-code`   | Files to map. Folder based grouping, imports and symbols for JS and TS.                                                         |
| `reader-git`    | Refs, files at a commit, exact changes between two points, pull request fetch.                                                  |
| `runner-node`   | Runs one example script in its own Node process.                                                                                |
| `worker-claude` | Runs `claude -p` with the person's own login.                                                                                   |
| `server`        | Local API, saved data, AI prompts, the `p32` command.                                                                           |
| `web`           | The UI. One folder per feature.                                                                                                 |

## Rules the code keeps

- **Same code, same map.** Grouping uses only the folder tree and fixed limits (about 6 to 12 boxes per level). Ids come from paths.
- **Nothing missed.** Every file git reports is in the change, even files with no box. Every changed file is in a point or counted as "in no point". A moved file counts for both folders.
- **No decision on unseen evidence.** A decision names the evidence it rests on: the files, the examples and their results, and what the person wanted once they rewrote it. The server refuses it when that is no longer the current one or was never sent out in this review. The changed lines of a file must have been sent too when no AI text describes it, or when the AI read only a part of it. The server knows what it sent, not what was read.
- **No old decision counts.** When the files or results of a point change, its decision stops counting. Rewriting what was wanted reopens every decision, and the log keeps both texts.
- **No signature on another version.** A signature and a send back name the version that was on screen. The server refuses them when the change has another version by then.
- **Gaps are named.** Files and languages the reader cannot follow are named, three at most and then how many more. A file that could not be read says so, instead of who imports it.
- **The record is frozen.** A signed review keeps the commits, files and points it was signed with. If the code moves on, the UI says so.
- **What is approved is what was seen.** A signature in a plain folder is refused when the snapshot differs from what was decided on. What cannot be read is listed with the reason and blocks the signature: a locked file, a folder without access, a submodule with uncommitted changes.
- **The base stays put.** A review keeps comparing with the commit it was started with. When the base branch gives another one, the signature waits until the person picks one. The choice and the files that left go into the log. The record holds the full base and head commit.
- **Nothing hidden in silence.** Edits git was told to ignore, renames in upper and lower case, long paths and names that are not UTF-8 are all listed. A repo inside a repo and a link to a folder give a warning. Text that may not show every change says so.
- **The record admits what is missing.** It marks sentences of the AI, and lists files whose code was not opened, files the AI read only in part, and examples that were not tried. It never says that nothing was left out.
- **A review from git is marked.** When the review file is in the last commit, nobody here can tell who signed it, and the tool says so.
- **One server per folder.** A second start is refused with the address of the first.
- **One change at a time.** Changes to one review are queued, so parallel clicks never lose a decision.

## Saved data

In `<project>/.p32`. Git ignores these files: they are one person's working files. To share reviews with a team, remove the `reviews/` line from `.p32/.gitignore`.

- `overlay.json`: parts, titles, lines, notes, box positions.
- `reviews/<id>.json`: one review with its points, examples, runs, decisions, log and signature. Verdicts per file from older versions stay in it and show in the record, but no longer count.
- `reviews/<id>.md`: the same review as a readable file. Rewritten on every change, so there is always a file to keep or send.
- `history/`: snapshots of a folder without git.

## AI

All AI calls go through the `Worker` contract. AI text is marked as AI, on screen and in the record.

- Points: what the change does, from the changed files. Large changes are read in batches. A file that is too long is read in part, and is then named.
- Examples: cases from the person's own sentences, and the second opinion on what is right.
- Parts: a draft of the parts of the product. It can only name folders and files that exist.
- Talk: one spoken turn. The answer is a short sentence to say, and at most one screen command and one box to open. It can never sign, send back, reopen or delete.

## UI

- Home: what needs the person on the left, the parts of the product on the right. Picking a change lights up the parts it touches.
- The page of a change: its points on the left, the evidence of the open one in the middle, the decision below it. The changed lines are one click away. What must be known before deciding (a moved base, what is missing) stays in sight above the sign button, which says what failed, was not tried or is in no point.
- Keys there: arrows for the next point, A to accept, B to send back, E for an engineer, C for the code, Escape for Home. Signing has no key on purpose.
- The map has three floors: Business (parts of the product), Architecture (folders and how they use each other), Code (files).
- Code floor: a small folder is a graph of its files. A bigger one shows a frame per subfolder with the changed and most used files, and says how many it leaves out. Lines show for the selected file. Files in frames cannot be dragged.
- The layout is picked by the shape of the window (wide, square, tall), so the same map in the same shape looks the same. Saved places win. When the layout fails or takes over 6 seconds, the boxes stand in plain rows and the map says so.
- The Uses tab lists what a box uses and what uses it, in the whole project. A box shows how many of those files are not on the map.
- The project name opens any other folder on this computer: through the system's folder window, by its path, or from the recent ones. The command palette does the same. The same server moves to that folder and the page starts fresh. Edits are saved first, so none can land in the other project. Other tabs follow when they get the focus.
- Click a box to open it on the right: its code, what it uses, notes, and for a part its settings.
- Drag between boxes to draw a line with a reason. Drag boxes to place them. Both are saved.
- Command palette on Ctrl+K reaches every action.
- A change of files on disk is read again every few seconds.
- In a plain folder, a new change starts from the last signature that still holds, not from a later snapshot.
- Start a change: branches are listed by where they are, with the current one marked, and a filter when there are many. It says when they were last updated and gets new ones only when asked. Two sides that are the same commit cannot be compared. A note about a pull request is shown before the change starts.
- Talk: talk to the product instead of clicking. The code folder is still named `voice`. Hold Space or the button to talk, or keep the microphone open. While a talk is on, Space does not press buttons, Enter does. Simple commands ("open billing", "next point") run on the spot, anything else goes to the AI. Its words are shown and spoken sentence by sentence as they come, then it acts. Talking, typing or Stop ends the voice and the request. The bar says where the sound goes: on this device when the browser has the language installed, otherwise to its speech service. Without a microphone the same bar takes typing. A question during a talk never takes the focus. Only a click or "yes, confirm" accepts it. Any other line cancels it and is then handled as usual.
- The voice of a talk: the most natural one the browser has for the person's English, one on this device first when it is natural too. The person can pick another one and a speed. The bar says when the spoken text goes to Microsoft or Google. Paths, code names and ids are turned into words before they are spoken. The voice sits behind the `Voice` interface, so another engine can replace it.
- When reading the code again fails, a bar says the page may be old. An edit that could not be saved stays and is tried again.
- Text from the AI cannot load anything from other sites: images are not shown, and the server sends a content security policy.
- Boxes never overlap. Dropping a box saves the place of every box in that view.
- Each feature is one folder under `packages/web/src/features` and adds itself through `src/plugins`.

## Not verified yet

- A real GitHub pull request. Tested against a local remote only.
- Speech in and out in a talk. The test browser has no microphone, so talks were tested by typing. Nobody has judged by ear which voice sounds best: the order comes from the names of the voices.
- The UI in a normal browser window. It was tested in an embedded pane that draws slowly.
