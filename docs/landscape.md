# Landscape

Checked 2026-12-24 from project pages and READMEs, not from running the tools. Recheck before big decisions.

| Project                                                             | What it is                                                                                    | Missing for our job                                                                                         |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| [code-review-graph](https://github.com/tirth8205/code-review-graph) | Local code graph so AI tools read less. Python, Tree-sitter, MCP. About 33k stars.            | Made for AI, not people. Group ids are reassigned on each save, so decisions cannot be pinned. No sign-off. |
| [lore-map](https://github.com/srihari7070/lore-map)                 | Edit a map in the browser, Claude builds the code. React Flow. 79 stars, last push June 2026. | No git coloring, no saved decisions, no approval record.                                                    |
| [PR Lens](https://github.com/coldteadotai/pr-lens)                  | Pull request as a diagram with green, amber, red.                                             | No approval feature mentioned.                                                                              |
| [CodeBoarding](https://github.com/CodeBoarding/CodeBoarding)        | Static analysis plus AI component map, tries to keep ids between runs.                        | No approval record mentioned.                                                                               |
| [signoff-ui](https://signoff-ui.vercel.app/)                        | React parts to approve agent changes hunk by hunk, with audit trail.                          | No map.                                                                                                     |

**Takeaway:** a pull request as a colored map already exists. Nobody found ties human decisions and sign-off to stable boxes. That is what we build on.
