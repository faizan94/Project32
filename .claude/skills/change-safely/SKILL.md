---
name: change-safely
description: Find and update everything connected to a change so nothing is forgotten. Use before changing, renaming, moving or deleting any existing function, type, interface, file, config key, route or UI part.
---

# Change safely

## Before the change

1. Name the thing being changed and what changes about it: its name, its inputs, its outputs, or its behaviour.
2. Find everything connected to it. Search the whole repo, not just the open files:
   - Callers and importers
   - Types and interfaces that include it
   - Tests
   - Config, env keys, routes, stored data shapes
   - UI that shows or sends it
   - `docs/`, `plans/` and comments that mention it
3. List what you found. If the list is long or crosses modules, show it to the user before editing.

## The change

4. Update the thing and every item on the list in the same step. No "fix the rest later".
5. If something on the list should stay as it is, say why.

## After the change

6. Search again for the old name or old shape. The result should be empty.
7. Run type checks, linter and tests.
8. Report: what changed, which connected places were updated, what was checked, what was not.
