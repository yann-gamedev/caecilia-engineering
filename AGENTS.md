# AGENTS.md — caecilia-engineering

You are building `caecilia-engineering`, an npx CLI that installs curated agent-skill packs from GitHub into a project's `.agents/skills/` and/or `.claude/skills/`.

## Read first, in this order

1. `docs/PRD.md` — scope. Anything under "Out of scope (v1)" must not be built.
2. `docs/DESIGN.md` — every screen and every user-facing string.
3. `docs/SPEC.md` — types, algorithms, CLI contract, tests. This is the contract.
4. `docs/STRUCTURE.md` — where files go.
5. `registry.json` — the data. Treat it as read-only unless the task is explicitly about the registry.

## Hard rules

- **Follow the docs over your own ideas.** If the docs are ambiguous or contradict each other, stop and ask Chris; do not guess. If you change behaviour, update the doc in the same change.
- **No new user-facing copy** outside `locales/en.json` + `locales/id.json`, and every new key goes into DESIGN.md §4 too. Both locale files must keep identical keys.
- **No new runtime dependencies** beyond SPEC §1 without asking.
- **Never modify upstream skill content.** Copy as-is; only add LICENSE / NOTICE / ATTRIBUTION.md.
- **Never write outside `--cwd`** (except OS temp). Clean up temp dirs in `finally`.
- **`core/` must not import `ui/`.** Only `src/ui/prompts.ts` imports `@clack/prompts`.
- **No symlinks**, plain copies only (Windows).
- Do not ask Chris to make visual/copy decisions you can find in DESIGN.md; do ask for anything DESIGN.md does not cover.

## Workflow

1. Work in small vertical steps. Suggested order:
   1. scaffold (package.json, tsconfig, tsup, vitest, eslint) → `npm run build` works
   2. `types.ts`, `core/registry.ts` + `registry.test.ts` + JSON Schema
   3. `core/resolve.ts` + tests (closure expectations in SPEC §4.1)
   4. `i18n.ts` + both locale files + `i18n.test.ts`
   5. `args.ts` + tests
   6. `core/download.ts` + tests (mock fetch)
   7. `core/assemble.ts`, `core/install.ts`, `core/lockfile.ts` + integration test
   8. `ui/*`, `commands/*`, `cli.ts`
   9. `scripts/validate-registry.ts`, README, THIRD_PARTY_NOTICES.md, CI
2. After each step: `npm run lint && npm test` must pass before moving on.
3. Commits: Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`). One logical change per commit.
4. Before saying a step is done, show the command output that proves it (test run, build, or a dry run of the CLI).

## Manual check before release

```bash
npm run build
node dist/cli.js --dry-run --lang en --target both --packs all --superpowers core --yes
node dist/cli.js list --json
npm run registry:validate
npm pack --dry-run   # confirm tarball < 200 KB and contains no skill content
```
Then run the interactive flow once in a real terminal on Windows and once on Linux/macOS.
