<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project notes

The project notes (`context.md`, `decision.md`, `flow.md`, `design.md`, `features.md`, `pitch/`) live in a separate private repo, cloned into `notes/` (ignored here). Read them before starting work and keep them current:

- `notes/context.md`: where work stands. Update "Now", "Next" and the Log after each meaningful step and before a long session ends.
- `notes/decision.md`: add an entry for any decision with a trade-off. Never delete an entry; mark it replaced.
- `notes/flow.md`: update it when a step in the data flow, a file or an API route changes.

Never commit them to this repo.
