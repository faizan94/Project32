---
name: choose-library
description: Pick an existing library instead of writing our own, and decide if it is used directly or behind an adapter. Use before adding any dependency or before writing code a library could already do.
---

# Choose a library

1. Name the need in one sentence.
2. Search for current options. Do not rely on memory for versions or status.
3. Check each candidate:
   - Maintained: release or commits in the last 6 months
   - Tested and widely used
   - License fits an open source core (MIT, Apache 2.0, BSD are fine; flag anything else)
   - Size and number of its own dependencies
4. Decide how it attaches:
   - **Direct**: the library is part of our core value and replacing it would mean a rewrite anyway.
   - **Adapter**: everything else. Our code calls our own small interface. Only the adapter imports the library.
5. Show the user the pick, the runner up, and direct or adapter. Wait for a yes before installing.
6. Pin the version. Add one line to `DECISIONS.md`.

Write our own code only if no library fits, and say why.
