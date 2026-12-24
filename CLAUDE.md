# Project 32 (temporary name)

A map of boxes and lines for reviewing and approving AI work. First job: code review for the person who signs off.

## How to talk

- Short answers, simple language, human tone. No praise, no em dashes.
- Challenge the idea. Focus on the work.

## Rules

### Care

1. Be careful with everything. Read before you change. Check before you claim.
2. Ask before big or hard to undo steps: new dependency, new module, deleting files, changing a public interface.
3. Say what you verified and what you did not. Never report "done" on untested work.
4. Small steps. One change at a time, and the project works after each one.
5. Never change one thing and forget what is connected to it. Use the `change-safely` skill for any change to existing code.

### When stuck

6. Two failed tries on the same problem means stop. Do a short research, then continue. Use the `research-when-stuck` skill.
7. Search before stating what exists today: tools, versions, APIs, competitors. Give the source and date.

### Simplicity

8. Simple, short and precise wins over complicated.
9. Build only what the current job needs. No "might need it later" code.
10. Remove before you add. Less code and fewer concepts is progress.

### Code quality

11. Structure the repo the way well known open source projects in our stack do. Before setting up a new area, look at two or three of them and follow the common pattern.
12. A new reader should find any feature from the folder names alone. Names say what a thing does.
13. One pattern per problem. If the code already solves something one way, do it the same way.
14. Comments are short, simple and true. Say why, not what. Fix or delete a comment when its code changes.
15. Formatter, linter and type checks run clean before work is called done.

### Modularity

16. Everything is modular: features, code, concepts.
17. One feature, one folder. Its code, tests and UI live together. Removing the folder removes the feature.
18. Each module has one job and a small public interface. Modules never reach into each other's insides.
19. The Map is the core. Readers, Workers and Tools are plug-ins behind an interface from day one.

### UI

20. Pages are built from small parts that can be moved, swapped or removed without touching the rest.
21. Colors, spacing, fonts and motion come from one set of design tokens. No one-off values in components.
22. The UI feels modern, smooth and easy. Fast response, soft motion, clean layout, few controls on screen at once.
23. Every action is reachable without hunting: a command palette first, voice later (see `plans/backlog.md`).

### Libraries

24. Use existing, tested libraries before writing our own. Use the `choose-library` skill.
25. A library that is our core value may be used directly. Any other library sits behind a thin adapter so it can be replaced later.

### Stability

26. Same input, same output. The same code must give the same map every run. Test for this.
27. Git changes are read exactly. A commit, branch or pull request maps to the boxes it really touches: new, changed, removed, moved or renamed. Nothing missed, nothing invented. Test this against real diffs.
28. Nothing changes without the person saying yes. This holds for the product and for how we build it.

### Docs and plans

29. `plans/` holds what we still need to build. It stays on this computer and is not in git. `docs/` holds what is built. Never mix them.
30. When a plan item is built, remove it from `plans/` and describe the result in `docs/` in the same change.
31. Both are short. One fact lives in one place. Link to it, never copy it.
32. No doc that repeats what the code or git history already says.
33. A decision gets one line in `DECISIONS.md`: date, choice, reason. The file stays on this computer and is not in git.
34. If a doc and the code disagree, fix or delete the doc in the same change.

## Skills

- `change-safely`: find and update everything connected to a change.
- `research-when-stuck`: short research when progress stops.
- `choose-library`: pick a library and decide direct use or adapter.
- `new-module`: checklist for adding a module or plug-in.

## Layout

- `packages/core`: map, overlay, review and plug-in contracts, plus pure logic. No I/O.
- `packages/reader-code`, `packages/reader-git`: Readers.
- `packages/worker-claude`: Worker.
- `packages/runner-node`: Runner, for examples.
- `packages/server`: local API and the `p32` command.
- `packages/web`: the UI. One folder per feature under `src/features`.

Run `pnpm check` before calling work done. Choices made so far are in `DECISIONS.md`. What is built is in `docs/overview.md`.
