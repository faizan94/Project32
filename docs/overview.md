# What is built

One job so far: deciding on a change, for the person who signs off and does not read code.

## How it works

1. `pnpm p32 <folder>` starts a local server and opens the UI.
2. The code reader turns the folder into a map. Boxes are folders and files. Lines are imports. On top stand the parts of the product, such as "Billing".
3. The person starts a review and writes what they asked for. A change is a comparison between two points (branch, commit, pull request, files on disk), or one point by itself, where every file counts as new.
4. The git reader says what changed: new, changed, removed, moved.
5. The AI says what the change does, one point per behaviour that changed, and writes examples with real values. No count is fixed: a small change gives few points, a large one many. Without AI the tool makes only its own two points.
6. When the person clicks Run, the examples run on the code before and after the change.
7. The person decides each point: accept, needs changes, or ask an engineer. Then they end the review once: sign off when every point is accepted, or finish as "needs changes" with a message to copy. Nothing is sent or released from the app. The record is saved in the folder.

## Choosing a folder

The server can move to another project folder while it runs, picked in the system's folder window or typed as a path. The code does not have to be on GitHub. Folders opened before are kept in `~/.p32/recent.json`. When a folder cannot be opened, the old one stays open. A tab of a folder that was left is told to reload.

Branches can be fetched from every remote on a click. The refs say when that last happened, by any tool.

## Folders without git

A plain folder works the same way. The tool keeps its own snapshots in `.p32/history` and the folder never becomes a repo. A folder that a bigger repo ignores counts as plain too. A review compares the files now with a snapshot, or with nothing. Signing saves a snapshot, so the next review shows only what changed since. `node_modules` and anything in a `.gitignore` stay out. A repo inside the folder is read file by file. If the folder becomes a repo later, its old reviews still work.

## Points, examples and runs

- A point is one sentence about behaviour, with the files it is about. It is what the person asked for, or not asked for. The AI only guesses which. The person's own answer sticks.
- The AI may add a doubt to a point. A doubt that would break what was asked, or cost money, privacy or data, is a possible problem and names the sentence it would break. Both are marked as AI guesses.
- The tool makes two points itself: one for existing checks that were deleted, changed or moved, with the names of the checks that were taken out, and one for files no other point speaks about.
- When the AI reads a change again, it never changes a decision, a label or a point the person worked on. A decided point that the new reading no longer has is listed as "No longer in the change".
- A point knows the code it was written for. When that code changes it is out of date, and it cannot be accepted until the AI has read the new version.
- The list is sorted by what is known: failed, possible problems, not asked for, not checked, examples passed.
- An example is one worked case under a point: one per case that can go differently, and more for a doubt of the AI. Its script returns a value and never says if that is right. What it should be comes from the AI, from the old code ("the same as before") or from the person. A second AI call says what it should be without seeing code. When the two differ, the person picks. When the person sets the value, the first answer is kept and they can go back to it.
- What the AI left out is said on the change: examples that are not about a sentence the person wrote, scripts that could take an error for a result or were too long to run, and files the AI saw only in part.
- Results are computed on every read: passed, failed or did not run. No route can set one. A run counts only for the exact version it ran on.
- Examples run in Node, in a separate copy of the code before and after, deleted afterwards. Files outside the copy, other programs and the network are closed off as far as Node can. The copy is not fully closed off, and the screen says so next to the button.

## Parts of the product

A part has a title, a summary and the folders and files it covers. The AI can draft the parts, and nothing is saved before the person keeps them. Until there are any, the top folders stand in. The person can mark a part "needs an engineer", and points that touch it say so. The AI cannot set that mark. Goals from older versions become parts when the file is read.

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
- **No decision on unseen evidence.** A decision names the evidence it rests on: the files, the examples and their results, and what the person wanted once they rewrote it. The server refuses it when that is no longer the current one or was never sent out in this review. Accepting needs a written reason when an example failed, when the AI gave two answers, when a check was deleted or changed, and for files nobody described. The server knows what it sent, not what was read.
- **No old decision counts.** When the files or results of a point change, its decision stops counting, and the screen says which changed: the code, an example or the request. Rewriting what was asked for reopens every decision, and the log keeps both texts.
- **No sign-off on another version.** Signing off and finishing as "needs changes" name the version that was on screen. The server refuses them when the change has another version by then.
- **Gaps are named.** Files and languages the reader cannot follow are named, three at most and then how many more. A file that could not be read says so, instead of who imports it.
- **The record is frozen.** A signed review keeps the commits, files and points it was signed with. If the code moves on, the UI says so.
- **What is approved is what was seen.** A signature in a plain folder is refused when the snapshot differs from what was decided on. What cannot be read is listed with the reason and blocks the signature: a locked file, a folder without access, a submodule with uncommitted changes.
- **The base stays put.** A review keeps comparing with the commit it was started with. When the base branch gives another one, the signature waits until the person picks one. The choice and the files that left go into the log. The record holds the full base and head commit.
- **Nothing hidden in silence.** Edits git was told to ignore, renames in upper and lower case, long paths and names that are not UTF-8 are all listed. A repo inside a repo and a link to a folder give a warning. Text that may not show every change says so.
- **The record admits what is missing.** It marks sentences of the AI, and says whether the code was opened, and lists files the AI read only in part and examples that did not run. It never says that nothing was left out.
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

- Home: one list of changes, what needs the person first, then what is done. A closed change with new code comes back to the top. The Map is one click away and is not needed to review.
- The page of a change: its points on the left under what is known about them, the open one in the middle, three equal decisions below it. One line on top says how the change stands. The files and changed lines are one click away. What must be known before deciding (a moved base, what is missing) stays in sight above the one button that ends the review. That button is named by what it will say: "Sign off", or "Finish: needs changes" as soon as one point needs changes. Before signing off, the window names every point without examples and every possible problem.
- The last decision can be undone from a line that stays until the next one.
- Keys there: arrows for the next point, A to accept, N for needs changes, E to ask an engineer, C for the files and code, Escape for Home. The end of a review has no key on purpose. Keys are locked while a decision is being saved.
- The map has three floors: Business (parts of the product), Architecture (folders and how they use each other), Code (files).
- Code floor: a small folder is a graph of its files. A bigger one shows a frame per subfolder with the changed and most used files, and says how many it leaves out. Lines show for the selected file. Files in frames cannot be dragged.
- The layout is picked by the shape of the window (wide, square, tall), so the same map in the same shape looks the same. Saved places win. When the layout fails or takes over 6 seconds, the boxes stand in plain rows and the map says so.
- The Uses tab lists what a box uses and what uses it, in the whole project. A box shows how many of those files are not on the map.
- The project name opens any other folder on this computer: through the system's folder window, by its path, or from the recent ones. The command palette does the same. The same server moves to that folder and the page starts fresh. Edits are saved first, so none can land in the other project. Other tabs follow when they get the focus.
- Click a box to open it on the right: its code, what it uses, notes, and for a part its settings.
- Drag between boxes to draw a line with a reason. Drag boxes to place them. Both are saved.
- Search on Ctrl+K reaches every action.
- A change of files on disk is read again every few seconds.
- In a plain folder, a new change starts from the last signature that still holds, not from a later snapshot.
- Review a change: one field for what was asked for. The app proposes what to compare, and "Change" opens the rest. Typed text is kept until the review starts. Branches are listed by where they are, with the current one marked, and a filter when there are many. It says when they were last updated and gets new ones only when asked. Two sides that are the same commit cannot be compared. A note about a pull request is shown before the change starts.
- Ask bar: type to the AI, or talk after a click on the microphone. The code folder is still named `voice`. Escape closes the answer, then the bar. Hold Space or the button to talk, or keep the microphone open. While a talk is on, Space does not press buttons, Enter does. Simple commands ("open billing", "next point") run on the spot, anything else goes to the AI. Its words are shown and spoken sentence by sentence as they come, then it acts. Talking, typing or Stop ends the voice and the request. The bar says where the sound goes: on this device when the browser has the language installed, otherwise to its speech service. Without a microphone the same bar takes typing. A question during a talk never takes the focus. Only a click or "yes, confirm" accepts it. Any other line cancels it and is then handled as usual.
- The voice of a talk: the most natural one the browser has for the person's English, one on this device first when it is natural too. The person can pick another one and a speed. The bar says when the spoken text goes to Microsoft or Google. Paths, code names and ids are turned into words before they are spoken. The voice sits behind the `Voice` interface, so another engine can replace it.
- When reading the code again fails, a bar says the page may be old. An edit that could not be saved stays and is tried again.
- Text from the AI cannot load anything from other sites: images are not shown, and the server sends a content security policy.
- Boxes never overlap. Dropping a box saves the place of every box in that view.
- Each feature is one folder under `packages/web/src/features` and adds itself through `src/plugins`.

## Not verified yet

- A real GitHub pull request. Tested against a local remote only.
- Speech in and out in a talk. The test browser has no microphone, so talks were tested by typing. Nobody has judged by ear which voice sounds best: the order comes from the names of the voices.
- The UI in a normal browser window. It was tested in an embedded pane that draws slowly.
