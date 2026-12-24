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

## What makes review and voice work

Checked 2026-12-24 by web search. These shaped the review order, the call and the AI wording.

- **Reading order matters more than anything else found.** In one study, defects in the file shown last had 64% lower odds of being found ([arXiv 2208.04259](https://arxiv.org/pdf/2208.04259), 2022). So the changed files are never listed A to Z.
- **Order by meaning.** Tools now group a change and show contracts before callers and tests ([CodeRabbit change stack](https://docs.coderabbit.ai/pr-reviews/change-stack), [Devin Review](https://cognition.com/blog/devin-review), 2026-01-21).
- **AI findings are claims, not verdicts.** AI review suggestions were adopted far less often than human ones, 16.6% against 56.5% ([arXiv 2603.15911](https://arxiv.org/html/2603.15911v1), 2026-03). We show where a claim points and never a single score.
- **A call needs an answer within about half a second** to feel like one. People leave about 200 ms between turns ([Picovoice](https://picovoice.ai/guide/voice-agents/voice-ux-latency-turn-taking/)). So the call acknowledges at once and speaks the answer as it arrives.
- **Browser speech has limits.** Recognition works in Chrome and Edge, partly in Safari, not in Firefox, and audio may be sent to the browser maker's servers unless on-device recognition is on ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)). The call says where audio goes and always takes typing.
- **Claude Code can keep one process open** for many prompts with `--input-format stream-json` ([CLI reference](https://code.claude.com/docs/en/cli-reference)). That removes the start-up cost from every answer.
