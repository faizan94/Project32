# Project 32

> The name is temporary.

See a codebase as a map of boxes and lines, then decide on a change without reading the code. Made for the person who signs off on work an AI wrote.

![The map of a small shop project during a review](docs/screenshot.png)

## Why

AI writes more code than a person can read. Bugs get caught. Drift does not: code that runs fine but is not what you asked for. You still sign off, and all you have is a chat window and a list of files.

Project 32 gives you a map and a few plain sentences instead. The boxes are the parts of your product. For each change you see what it does, what was tried with real values, and what nobody checked. You decide each point, then sign off once. Your sign-off covers exactly that version, and a record of it is saved as a file.

## Quick start

You need [Node.js](https://nodejs.org) 22 or newer, [pnpm](https://pnpm.io) and [git](https://git-scm.com).

```sh
pnpm install
pnpm build
pnpm p32 path/to/your/project
```

This opens http://localhost:4320. To change project later, click the project name in the top bar and pick another folder.

Any folder works: a git repo, or a plain folder without git. Private code is fine. Everything is read from your disk. Nothing is uploaded unless you use an AI feature, see below.

The AI features are optional. They use [Claude Code](https://claude.com/claude-code) with your own sign-in:

```sh
claude auth login
```

## What you can do

- **Read the map.** Three floors: Business (the parts of your product), Architecture (folders), Code (files). The AI can draft the parts, you correct them.
- **Review a change.** Write what you asked for. The app proposes what to compare: two branches, one whole branch, or the files on disk. The AI says what the change does, one point per behaviour that changed, worst first.
- **Try it with real values.** Examples run on the code before and after the change, only after you say yes. They run on a copy, which is not fully closed off.
- **Decide point by point**: accept, needs changes, or ask an engineer. If the code or a result changes later, your decision no longer counts and the point asks for a new look.
- **End it once.** Sign off when every point is accepted, or finish as "needs changes" and copy the message for whoever made the change. Before you sign off, you see what no example checked and every possible problem. The record is saved as a readable file in `.p32/reviews`.
- **Ask the AI.** Type, or click the microphone and speak. It can open things for you. It can never decide, sign off or delete.
- **Reach everything with `Ctrl+K`.**

## How it works

- Runs on your computer only. The server listens on `localhost` and refuses requests from other sites.
- The same code always gives the same map.
- Git changes are read exactly: new, changed, removed, moved and renamed files.
- Your parts, notes, reviews and box positions live in `.p32` inside the project. Git ignores them unless you choose to share them.
- When you use an AI feature, the code it needs is sent to Claude through Claude Code. Nothing else leaves your machine.

More detail: [docs/overview.md](docs/overview.md).

## Limits today

- Imports are read for TypeScript and JavaScript. Other languages show their files, without lines between them.
- The AI sign-in route is for your own use. A shared or hosted version would need API keys.
- Speech uses your browser's voices. Microsoft Edge has the most natural ones built in.
- Tested on Windows. macOS and Linux should work but are not tested yet.

## Develop

```sh
pnpm dev      # server on 4320, UI on 5173 with live reload
pnpm check    # types, lint and tests
```

The code is a pnpm workspace:

| Folder                   | What it is                                                   |
| ------------------------ | ------------------------------------------------------------ |
| `packages/core`          | The map, the review model and the plug-in contracts. No I/O. |
| `packages/reader-code`   | Reads code into boxes and lines.                             |
| `packages/reader-git`    | Reads git changes and plain folders.                         |
| `packages/runner-node`   | Runs an example in its own Node process.                     |
| `packages/worker-claude` | Runs the AI through Claude Code.                             |
| `packages/server`        | The local API and the `p32` command.                         |
| `packages/web`           | The UI. One folder per feature.                              |

Rules for working on it are in [CLAUDE.md](CLAUDE.md).
