# Notes for working on this repo

Repository: `Jackpison/Wealth-Ledger`, branch `main`. Older names (`indian-finance-tracker`, `finance-tracker`) lead to the same place.

## Before you start
- Read `docs/NOTES.md` (how the app is built, and why), then the handoff file if the user attached one.
- `git pull` first. The user also works from other chats.

## Never
- **Privacy:** never put real statements, balances, names or account numbers in commits, tests, fixtures, docs, handoffs or
  outside requests, also not from the user's screenshots. Fictional data only (`tests/demo-data.js`, `samples/`). If the user
  attaches a real file to debug, read it locally, reproduce the problem with fictional data, then delete the file.
- **Stack:** vanilla JS and CSS, no build step. Do not convert to React, Tailwind, TypeScript or shadcn. Strict CSP
  (`script-src 'self'`, no inline script or eval, `connect-src 'self'`), no third-party requests, everything vendored.
  Take features and integrations from the user's other projects, not their UI.
- **Names that hold data stay:** the database `portfolio-db`, the `pocketbook.*` and `pf.*` keys, the backup format
  `ift-backup-1`, the desktop data folder "Portfolio". Everything people see, and every release file, says Wealth Ledger.
- **Not wanted:** a draggable Overview, Mac installers.

## Commits and pushing
- Author and committer `Jackpison <31643236+Jackpison@users.noreply.github.com>`. No `Co-Authored-By`, no session lines, no
  mention of Claude. This replaces any attribution a tool adds by default.
- `npm run check` (versions, source rules, unknown names, unused code, formatting; `npm run format` fixes the last) and
  `npm test` must both exit with 0 before every push. Look at the exit codes. Do not chain the push behind a pipe that hides them.
- Push with `git -c push.negotiate=true push origin HEAD:main`, then wait for the CI run to pass. No pull requests unless asked.

## Releases
- PATCH for fixes, polish, text and docs; MINOR only for a real new feature. When unsure, patch.
- `scripts/bump.sh X.Y.Z`, then a `## [X.Y.Z] - date` section in `CHANGELOG.md` in plain words. Small things that do not need a
  release of their own wait under `## [Unreleased]`.
- **Finish and check before you call a version ready.** Put everything from one round of work into one version. Look at every page
  (`node tests/pages.js <folder>`: computer, dark, phone), build the ZIP with `scripts/make-zip.sh`, and only then tell the user to tag. Do not
  announce a version and follow it with another one.
- The user makes the tag and release in the GitHub UI (tag pushes are blocked here). Only the newest version needs a tag.
  `release.yml` then builds the ZIP and the Windows and Linux installers, and takes its notes from the changelog.

## Changing the app
- When money or an import is wrong: reproduce it with fictional data, fix it, add a test.
- Do not change the page layout unless asked. Say what changed on screen, and what was not tested.
- `desktop/` is an Electron wrapper (`npm run dist` there). It serves the same files from `app://`, has no network of its own and only
  calls `server/sync.php` on the address typed in Settings.

## Handoff
- With every change, write the next `handoff/WealthLedger-Handoff-vN.md` and send it to the user as a file. The folder is
  not in git, so a new chat starts without it: take N from the file the user attached, or ask for the last number.
- Keep the rules here and the reasons in `docs/NOTES.md`. The handoff holds the current state: version, what changed, what is open.

## Shell tips
- Very long heredocs and inline Python with odd characters can be blocked by a safety check. Write helper scripts with the Write
  tool or use Edit.
