# Project 32 (temporary name)

A map of boxes and lines for reviewing and approving code. Made for the person who signs off.

## Run

```
pnpm install
pnpm build
pnpm p32 <path to a project folder>
```

Opens http://localhost:4320. AI features need Claude Code signed in (`claude auth login`).

## Develop

```
pnpm dev      # server on 4320, UI on 5173
pnpm check    # types, lint, tests
```

- Rules: [CLAUDE.md](CLAUDE.md)
- What is built: [docs/overview.md](docs/overview.md)
- What is next: [plans/backlog.md](plans/backlog.md)
- Why: [DECISIONS.md](DECISIONS.md)
