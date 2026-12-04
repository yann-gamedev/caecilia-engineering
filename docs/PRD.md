# PRD — caecilia-engineering

Status: Draft v1 · Owner: Chris · Last updated: 2026-12-04

## 1. Summary

`caecilia-engineering` is an npm package run with `npx caecilia-engineering`. It opens an interactive, bilingual (English / Bahasa Indonesia) terminal installer that lets a developer pick curated **packs** of agent skills from well-known GitHub repositories and installs them into their project's `.agents/skills/` (and/or `.claude/skills/`) folder.

## 2. Problem

Good agent skills are scattered across many repositories, each with its own install method (plugins, hooks, custom CLIs, manual copy). Some ship skills that only work with a paid service or an extra tool, some depend on each other, and licenses differ (MIT, Apache-2.0, CC-BY-4.0). A developer who just wants "the good skills in my project" has to read eight READMEs.

Generic tools such as `npx skills add owner/repo` can install any repo, but they do not curate: they install whatever the repo contains, including maintainer-only or service-bound skills, and do not warn about missing runtimes.

## 3. Value proposition (why this exists)

1. **Curated** — each pack contains only the skills that work standalone. Service-bound and maintainer-only skills are excluded on purpose.
2. **Bilingual** — every prompt, hint and note is available in English and Indonesian.
3. **Honest about dependencies** — the installer shows what each pack needs (Python, a separate CLI, a missing hook) before installing.
4. **Reproducible** — every pack is pinned to an exact upstream commit, so the same package version always installs the same files.
5. **License-correct** — upstream LICENSE/NOTICE/attribution files travel with every installed skill.

## 4. Users

| User | Need |
|---|---|
| Solo developer using an AI coding agent (Claude Code, Codex, Cursor, Gemini CLI, etc.) | Install a good skill set in under a minute |
| Indonesian student / developer | Read the installer in Bahasa Indonesia |
| Team lead setting up a shared repo | Commit `.agents/skills/` so the whole team gets the same skills |
| CI / another agent | Run the installer non-interactively with flags |

## 5. Scope

### In scope (v1)

- `npx caecilia-engineering` → interactive **install** (default command).
- `npx caecilia-engineering list` → show available packs and what is installed in the current project.
- Language selection: English, Indonesia (default preselected from system locale).
- Target selection: Universal (`.agents/skills/`), Claude Code (`.claude/skills/`), or both.
- 8 packs, selected per pack (multiselect): Superpowers, Ponytail, Caveman, UI/UX Pro Max, Anti Slop, Unslop, REA, Grill Me.
- **Superpowers exception**: user chooses a preset (Full / Core / Quality) or individual skills; required sub-skills are added automatically and shown.
- Download from GitHub at install time, pinned to the commit in `registry.json`.
- Conflict handling when a skill folder already exists.
- Lockfile recording what was installed.
- Post-install notes per pack.
- Non-interactive mode via flags.
- Works on Windows, macOS, Linux (Node.js ≥ 22).

### Out of scope (v1)

- `update`, `remove`, `doctor` commands (lockfile is written now so these can be added in v2).
- Installing hooks, MCP servers, subagent definitions or upstream CLIs.
- Global (user-level) install into `~/.claude/skills` etc.
- Offline install / bundling skill files inside the npm package.
- Modifying upstream skill content (no rewriting of `SKILL.md`).
- Automated upstream update bot (planned v1.1: GitHub Action that opens a PR bumping `ref`s).

## 6. User stories

1. As a developer, I run `npx caecilia-engineering`, choose Indonesia, pick "Caveman" and "Unslop", confirm, and find both packs in `.agents/skills/` within a minute.
2. As a Superpowers user, I pick the "Quality" preset and get only TDD, debugging, verification and review skills.
3. As a Superpowers user, I pick "writing-plans" alone and the installer tells me it also added `subagent-driven-development` and `using-git-worktrees` because `writing-plans` needs them.
4. As a user who already wrote my own `design` skill, I am asked before it is overwritten by UI/UX Pro Max.
5. As a user, I run `npx caecilia-engineering list` and see which packs are installed, from which commit, into which target.
6. As a CI pipeline, I run `npx caecilia-engineering --lang en --target agents --packs caveman,grill-me --yes` and it exits 0 with no prompts.
7. As a user behind a slow or broken connection, a failed download leaves my project untouched and tells me what failed.

## 7. Functional requirements

| ID | Requirement |
|---|---|
| FR-1 | Default command (no subcommand) runs the interactive installer. |
| FR-2 | First prompt is language: English / Indonesia. Preselect Indonesia when the system locale starts with `id`. All later output uses the chosen language. |
| FR-3 | Second prompt is target: Universal `.agents/skills/` (default), Claude Code `.claude/skills/`, or both. |
| FR-4 | Third prompt is a multiselect of packs. Each option shows the pack name and a one-line description in the chosen language. At least one pack is required. |
| FR-5 | If Superpowers is selected: prompt for preset (Full / Core / Quality / Custom). Custom opens a multiselect of its 15 skills. |
| FR-6 | Superpowers selection is expanded with the transitive closure of `requires`. Auto-added skills are listed in the summary with the reason. |
| FR-7 | Before installing, show a summary: target path(s), packs, skill count, notes/warnings per pack. User confirms (default Yes). |
| FR-8 | Download each needed repo once as a tarball of the pinned commit; extract only the needed skill paths and license files. |
| FR-9 | Stage everything in a temp directory. Only after all downloads succeed, copy into the target(s). If any download fails, write nothing. |
| FR-10 | Each installed skill folder is a full copy of the upstream folder, plus the pack's license file(s) and, for CC-BY, an `ATTRIBUTION.md`. |
| FR-11 | If a destination skill folder already exists, ask: overwrite / skip / overwrite all / skip all. Non-interactive: skip and warn, unless `--force`. |
| FR-12 | Write/merge a lockfile at `.agents/caecilia-engineering.lock.json` recording pack, ref, skills, target and timestamp. |
| FR-13 | After install, print per-pack notes and a short "what next" line. |
| FR-14 | `list` prints all packs with description, and marks installed ones (from lockfile) with target and short ref. Supports `--lang` and `--json`. |
| FR-15 | Flags: `--lang`, `--target`, `--packs`, `--superpowers`, `--yes`, `--force`, `--dry-run`, `--cwd`, `--help`, `--version`. Any missing value is prompted for unless `--yes` is set, in which case defaults apply. |
| FR-16 | Before commit, Ctrl+C cancels with exit 130, no project writes, and staging cleanup. Commit starts before the first project mkdir/rm/cp. First SIGINT during commit is deferred: print a finishing message, complete copies and lockfile, clean staging, then exit 130. Second SIGINT stops before the next skill, allows the in-flight skill to finish, records fully written skills in the lockfile, cleans staging, then exits 130. Report a failed lockfile write without retry. No third-signal hard exit; further signals never bypass cleanup. |

## 8. Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-1 | Node.js ≥ 22. ESM. Runs on Windows (PowerShell, cmd, Git Bash), macOS, Linux. |
| NFR-2 | No symlinks; plain file copies only (Windows symlinks need admin). |
| NFR-3 | Published package size < 200 KB (no skill content bundled). |
| NFR-4 | Honors `HTTPS_PROXY` / `HTTP_PROXY` and an optional `GITHUB_TOKEN`. |
| NFR-5 | Never writes outside `--cwd` (default `process.cwd()`), except the OS temp directory. Path traversal in tarball entries is rejected. |
| NFR-6 | No telemetry. No network calls other than GitHub tarball downloads. |
| NFR-7 | Works in non-TTY environments when `--yes` is passed; without a TTY and without `--yes`, exits 2 with a clear message. |

## 9. Success criteria (v1)

- Fresh project: interactive install of all 8 packs completes on Windows and Linux.
- `registry:validate` script confirms every `path` and license file exists at every pinned `ref`.
- Unit test coverage for dependency resolution, conflict policy, lockfile merge, i18n completeness.
- Published to npm as `caecilia-engineering` (name confirmed available on 2026-12-04).

## 10. Risks

| Risk | Mitigation |
|---|---|
| Upstream repo moves or deletes a skill | Pinned commit; `registry:validate` in CI before each release |
| Upstream renames skills that reference each other (`superpowers:x`) | We copy unmodified; documented as a known limitation |
| GitHub unreachable / rate-limited | Retry with backoff; `GITHUB_TOKEN` support; atomic staging |
| User's own skill overwritten | Conflict prompt; skip by default in non-interactive mode |
| License drift (upstream changes license) | License is recorded per `ref`; re-checked when bumping `ref` |
| Overlap between UI packs (UI/UX Pro Max, Anti Slop, Unslop) | Descriptions make the difference clear; no automatic blocking |
