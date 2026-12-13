# Git Workflow Rule — Mandatory Feature Branches

- **Never develop features directly on `main`:** before creating code files, applying a change (`/spec-apply`), or editing artifacts for a new feature, verify the active branch (`git branch --show-current`).
- **Create branch from updated `main`:** if you are on `main`, create and switch to a dedicated branch before editing:
  - Features / Roadmap changes: `feat/<change-id-or-slug>` (e.g., `feat/add-custom-lint-rule`).
  - Fixes / Hotfixes: `fix/<slug>` or `hotfix/<slug>`.
  - Maintenance / Chore: `chore/<slug>`.
- **Change isolation:** each `unchained` change or roadmap increment lives on its own branch (or dedicated `git worktree`) until it passes `pnpm build`, `pnpm lint`, `pnpm test`, and `pnpm check:arch` and merges into `main`.
- **Automatic merge after `/spec-archive`:** in this repository, once `/spec-verify` is approved and `/spec-archive` completes with all gates green (`pnpm build`, `pnpm lint`, `pnpm test`, `pnpm check:arch`, and `node bin/unchained.js lint specs-workspace/specs --corpus`), the change branch is automatically merged into `main`.
- **Post-merge self-hosted update:** immediately after merging into `main`, update the `unchained` used by this repository by running `pnpm build` and `node bin/unchained.js sync --update-lock` so the binary and compiled skills stay current.
- **Explicit exception:** only edit directly on `main` when the user explicitly authorizes it (e.g., repository normalization or global bootstrap rules).
