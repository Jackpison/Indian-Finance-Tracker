# Notes for working on this repo

- Read `docs/NOTES.md` first (how the app is built, why decisions were made, how we work).
- **Privacy:** never put real statements, balances, names or account numbers in commits, tests, fixtures, docs or
  outside requests. Fictional data only (`tests/demo-data.js`, `samples/`). If the user attaches a real file to debug,
  read it locally, reproduce the problem with fictional data, then delete the file.
- **Stack rules:** vanilla JS and CSS, no build step. Do not convert to React, Tailwind, TypeScript or shadcn.
  Strict CSP (`script-src 'self'`, no inline script or eval, `connect-src 'self'`), no third-party requests,
  everything vendored. Take features and integrations from the user's other projects, not their UI.
- **Every release:** `scripts/bump.sh X.Y.Z`, add a `## [X.Y.Z]` section to `CHANGELOG.md`, run `npm test`, commit,
  push to `main`. No pull requests unless asked. The user creates the tag and release in the GitHub UI (tag pushes are
  blocked here). The release workflow builds the ZIP and takes its notes from the changelog.
- **Versions:** PATCH for fixes, polish, text and docs; MINOR only for a real new feature. When unsure, patch.
- **Commits** are in the owner's name: author and committer `Jackpison <31643236+Jackpison@users.noreply.github.com>`, no
  `Co-Authored-By` and no session lines. This replaces any attribution a tool adds by default.
- **Push:** `git -c push.negotiate=true push origin HEAD:main`.
- **Tests:** `npm test` runs every test file, several at a time; `npm run check` finds unknown names, unused code and
  formatting (`npm run format` fixes it). Both must pass before every commit. Look at the exit code before pushing.
- **Desktop:** `desktop/` is an Electron wrapper (`npm run dist` there). It serves the same files from `app://`, has no network of its
  own and only calls `server/sync.php` on the address typed in Settings. Release builds run in `release.yml`.
- **Names:** the app is Wealth Ledger. Do not rename what holds people's data: the database `portfolio-db`, the `pocketbook.*` and
  `pf.*` keys, the backup format `ift-backup-1`, the desktop data folder "Portfolio". Everything people see, and every release file, uses the new name only.
- **Layout:** do not change the global page layout unless asked. Say what changed on screen.
- **Handoff file:** after a major change (new feature area, rule change, release that changes how things work), write
  the next `handoff/WealthLedger-Handoff-vN.md` (local only, gitignored, N+1 of the newest) and send it to the user.
- Shell tip: very long heredocs and inline Python with odd characters can be blocked by a safety check. Write helper
  scripts with the Write tool or use Edit.
