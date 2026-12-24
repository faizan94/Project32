---
name: new-module
description: Checklist for adding a module or plug-in (reader, worker, tool, or core part). Use before creating a new module, feature folder or plug-in.
---

# New module

Before writing code, answer these. If one has no clear answer, stop and ask.

1. **Job**: what is its one job, in one sentence?
2. **Need**: which current task needs it? If none, do not build it.
3. **Exists**: can an existing module or a library do this? See `choose-library`.
4. **Type**: core (Map) or plug-in (Reader, Worker, Tool)? Plug-ins implement the shared plug-in interface and nothing else.
5. **Interface**: what is the smallest public interface? List its functions and types.
6. **Dependencies**: which modules does it use? It may use their public interface only. No circular dependencies.

Then:

- Get a yes from the user on the answers above.
- Build the interface first, then the inside.
- Add tests for the public interface. If the output must be stable, test that the same input gives the same output twice.
- Removing the module must not break anything except its direct users.
