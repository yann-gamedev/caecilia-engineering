# SPEC — caecilia-engineering v1

Technical specification. Read `PRD.md` for the why and `DESIGN.md` for screens and copy. Folder layout is in `STRUCTURE.md`.

## 1. Stack

| Concern | Choice | Notes |
|---|---|---|
| Runtime | Node.js ≥ 22 | `"engines": { "node": ">=22" }` |
| Language | TypeScript (strict), ESM | compiled with `tsup` to `dist/` |
| Prompts | `@clack/prompts` | single UI library, do not mix with inquirer/prompts |
| Colors | `picocolors` | respects `NO_COLOR` |
| Arg parsing | `node:util` `parseArgs` | no extra dependency |
| Tarball extract | `tar` (npm, v7) | streaming extract with `filter` |
| HTTP | global `fetch` (undici) | proxy via `undici` `EnvHttpProxyAgent` when `HTTPS_PROXY`/`HTTP_PROXY` is set |
| Tests | `vitest` | unit + one integration test with a local tarball fixture |
| Lint/format | `eslint` + `prettier` (default config) | |

Runtime dependencies are limited to: `@clack/prompts`, `picocolors`, `tar`, `undici`. Adding any other runtime dependency requires updating this table.

## 2. package.json essentials

```json
{
  "name": "caecilia-engineering",
  "version": "1.0.0",
  "type": "module",
  "bin": { "caecilia-engineering": "dist/cli.js" },
  "files": ["dist", "registry.json", "locales", "README.md", "LICENSE", "THIRD_PARTY_NOTICES.md"],
  "engines": { "node": ">=22" },
  "scripts": {
    "build": "tsup",
    "dev": "tsx src/cli.ts",
    "test": "vitest run",
    "lint": "eslint . && prettier --check .",
    "registry:validate": "tsx scripts/validate-registry.ts",
    "prepublishOnly": "npm run lint && npm test && npm run registry:validate && npm run build"
  }
}
```

`dist/cli.js` must start with `#!/usr/bin/env node` (set via tsup `banner`).

## 3. Data model

### 3.1 Registry (`registry.json`, bundled)

```ts
type Lang = "en" | "id";
type Localized = Record<Lang, string>;

interface Registry {
  registryVersion: 1;
  updatedAt: string;               // YYYY-MM-DD
  packs: Pack[];
}

interface Pack {
  id: string;                      // kebab-case, unique
  name: string;                    // display name
  repo: string;                    // "owner/name"
  ref: string;                     // full 40-char commit SHA, never a branch
  license: {
    spdx: string;                  // e.g. "MIT", "Apache-2.0", "CC-BY-4.0"
    files: string[];               // repo-root-relative license files to copy into every skill
    attribution?: string;          // if set, written to ATTRIBUTION.md in every skill
  };
  selectable: boolean;             // true only for superpowers in v1
  description: Localized;
  notes?: Record<Lang, string[]>;  // shown in summary and after install
  skills: SkillEntry[];
  presets?: Preset[];              // only meaningful when selectable
}

interface SkillEntry {
  name: string;                    // destination folder name; unique across the whole registry
  path: string;                    // repo-root-relative folder containing SKILL.md
  requires?: string[];             // same-pack skill names, auto-added (transitive)
  recommends?: string[];           // same-pack skill names, informational only (not used in v1 UI)
}

interface Preset {
  id: string;                      // "full" | "core" | "quality"
  label: Localized;
  skills: "*" | string[];
}
```

A JSON Schema with the same rules lives in `schema/registry.schema.json` and is checked by a unit test.

**Registry invariants** (unit-tested, `src/core/registry.ts#assertValid`):
1. Pack ids unique; skill names unique across **all** packs.
2. `ref` matches `/^[0-9a-f]{40}$/`.
3. Every `requires`/`recommends`/preset entry names a skill in the same pack.
4. Cycles in `requires` are allowed; resolution must still terminate (use a visited set).
5. Both `en` and `id` present for every `Localized`, and `notes.en.length === notes.id.length`.

### 3.2 Install plan (internal)

```ts
interface PlanItem {
  pack: Pack;
  skills: SkillEntry[];            // final, after dependency expansion
  autoAdded: string[];             // names added by `requires`
  presetId?: string;               // for superpowers
}
interface InstallPlan {
  lang: Lang;
  cwd: string;                     // absolute
  targets: TargetDir[];            // ".agents/skills" | ".claude/skills"
  items: PlanItem[];
  force: boolean;
  dryRun: boolean;
  interactive: boolean;
}
type TargetDir = ".agents/skills" | ".claude/skills";
```

### 3.3 Lockfile (`<cwd>/.agents/caecilia-engineering.lock.json`)

Always at this path, whatever the target (so one file covers both targets).

```ts
interface Lockfile {
  lockfileVersion: 1;
  tool: { name: "caecilia-engineering"; version: string };
  packs: Record<string /* pack id */, LockedPack>;
}
interface LockedPack {
  repo: string;
  ref: string;
  license: string;                 // spdx
  installedAt: string;             // ISO 8601
  targets: TargetDir[];
  skills: string[];                // names actually written (skipped conflicts excluded)
  preset?: string;
}
```

Merge rule: per pack id, the new entry replaces the old one, but `targets` is the union of old and new targets, and `skills` is the union per target (v1 stores a single union list). Packs not touched in this run are preserved. JSON is written with 2-space indent and a trailing newline, keys sorted by pack order in the registry.

## 4. Algorithms

### 4.1 Superpowers selection

```
input: preset id OR explicit list of skill names
if preset.skills == "*": chosen = all skills
else chosen = preset.skills or explicit list
closure = BFS over `requires` starting from chosen (visited set)
autoAdded = closure − chosen   (keep registry order)
final = closure sorted by registry order
```

Expected results (pinned in a unit test):
- `core` → 9 skills: using-superpowers, brainstorming, writing-plans, executing-plans, subagent-driven-development, using-git-worktrees, finishing-a-development-branch, test-driven-development, verification-before-completion.
- `quality` → 5 skills, `autoAdded = []`.
- `["writing-skills"]` → writing-skills + test-driven-development.

Non-selectable packs always install all `skills`.

### 4.2 Download and staging

For each distinct `(repo, ref)` in the plan (one download per repo even if several packs share it):

1. URL: `https://codeload.github.com/{owner}/{repo}/tar.gz/{ref}`.
2. Headers: `User-Agent: caecilia-engineering/<version>`; `Authorization: Bearer $GITHUB_TOKEN` if set.
3. Timeout 60 s per attempt (`AbortSignal.timeout`). Retry up to 3 attempts total on network error or HTTP 5xx/429, backoff 1 s, 3 s. HTTP 404 → no retry, error "repository or commit not found".
4. Stream the response body into `tar.x({ cwd: stagingDir, filter, strip: 1 })`.
   - The tarball root is `<repo>-<ref>/`; `strip: 1` removes it.
   - `filter(path)` keeps an entry only if it is inside one of the pack's skill `path`s or equals one of `license.files`.
   - Reject (throw) any entry whose normalized path is absolute or contains `..` (defence in depth; `tar` already guards this).
   - Skip symlink and hardlink entries; warn once per pack if any were skipped.
5. Staging dir: `fs.mkdtemp(os.tmpdir() + "/caecilia-")`, one subfolder per repo. Always removed in a `finally` block.
6. After extraction, verify every expected skill folder exists and contains `SKILL.md`; otherwise fail with "upstream layout changed: <path>".

All downloads run sequentially (simpler output, avoids rate limits). If any repo fails, abort before touching the project.

### 4.3 Assembly per skill

For each skill in the plan, build `staging/out/<skill.name>/`:
1. Copy upstream folder `staging/<repo>/<skill.path>/` recursively (`fs.cp`, `recursive: true`, `dereference: false`).
2. Copy each `license.files[i]` to the skill folder under the same base name. If the upstream skill folder already has a file with that name, keep upstream's and do not overwrite.
3. If `license.attribution` is set, write `ATTRIBUTION.md` containing the attribution string.
4. Never modify any upstream file.

### 4.4 Conflict resolution and commit

For each target in `plan.targets`, for each assembled skill:

```
dest = cwd/target/skill.name
if not exists(dest): write
else:
  ours = lockfile.packs[pack.id]?.skills includes skill.name
  if plan.force: overwrite
  elif not interactive: skip + warn (conflict.skippedWarn)
  else: prompt (default Overwrite if ours, else Skip); honor "all" answers for the rest of the run
overwrite = rm -rf dest, then fs.cp(staged, dest)
```

Resolve all conflict prompts before project writes. Write order: all skills for target 1, then target 2. Then write/merge the lockfile once for fully written skills. No backup or restore copies are made.

The installer exposes commit state and completed destinations to the CLI. `projectMutated` starts false and becomes true immediately before the first project `mkdir`/`rm`/`cp`, not inside the copy callback. This is the commit boundary; parent creation for the lockfile is also a project mutation. Before crossing it, check for pending cancellation. A dry run or an all-skipped run with no writes never crosses it.

- **Before commit:** SIGINT aborts prompts/download/staging, writes nothing to the project, removes staging in `finally`, prints `cancel`, and exits 130.
- **First SIGINT after the boundary:** `cli.ts` prints `commit.finishing` once and defers cancellation. Do not abort an in-flight copy or skip later planned copies on this first signal. Complete copies and the lockfile, remove staging in `finally`, then print `commit.finishedAfterCancel` and exit 130. Retain commit state through final cleanup so a signal during cleanup is not silently reported as exit 0.
- **Second SIGINT after the boundary:** Print `commit.forcedExit` with fully written destinations at that moment. Stop before the next skill; an in-flight skill operation may finish. Add that destination to the completed list only after its copy succeeds. Write/merge the lockfile once for all fully written skills, including the last completed in-flight copy; if lockfile writing has already begun, let it finish. If the write fails, include translated `error.lockfileWrite` in the cancellation report and do not retry. Remove staging in `finally`, then exit 130. Further SIGINTs do not hard-exit or bypass cleanup. There is no third-signal hard exit in v1.

Track completed destinations relative to cwd, including target, so both-target copies are distinguishable in `{skills}`. Use `[]` for an empty completed list. Only successful full copies count; partially deleted or partially copied destinations may remain but are not listed as completed.

A non-cancellation failure while copying (disk full, permission, or failed overwrite removal) stops further skills, leaves changes in place, still attempts the lockfile once for completed writes, and exits 1. Any error after `projectMutated` becomes true renders its typed error plus `error.partialInstall` with completed destinations; never print `error.nothingWritten`. Report both copy and lockfile errors if both occur. If SIGINT was requested, exit 130 after reporting any failure and cleanup; print `commit.finishedAfterCancel` only when the deferred installation completed successfully. Staging is always removed in `finally`, including cancellation and filesystem failures. SIGINT handling lives solely in `cli.ts`; output-only progress must not read stdin or terminate the process.

`--dry-run`: run everything up to and including conflict detection, print what would be written/overwritten/skipped, write nothing, exit 0.

## 5. CLI contract

```
caecilia-engineering [install] [options]
caecilia-engineering list [--lang en|id] [--json] [--cwd <dir>]

Options
  --lang <en|id>            Interface language
  --target <agents|claude|both>
  --packs <ids>             Comma-separated pack ids, or "all"
  --superpowers <value>     Preset id (full|core|quality) or comma-separated skill names
  -y, --yes                 Accept defaults and skip confirmations
  --force                   Overwrite existing skill folders without asking
  --dry-run                 Show what would happen, write nothing
  --cwd <dir>               Project directory (default: current directory)
  -h, --help
  -v, --version
```

Defaults when `--yes` and value missing: lang = from locale (`id` if `Intl.DateTimeFormat().resolvedOptions().locale` or `LANG` starts with `id`, else `en`); target = `agents`; superpowers = `full`. `--packs` is **required** with `--yes` (no implicit "install everything").

Validation errors (unknown pack/skill/preset, bad enum value) → message from string table + usage, exit 2. Pre-scan raw argv for valid `--lang id` / `--lang=id` (and English equivalents) before strict parsing so native parser errors also use the explicit language. Stop the pre-scan at `--`; the last valid explicit language wins.

Exit codes: `0` success (including dry run and all-skipped), `1` runtime failure (download, filesystem), `2` usage error / no TTY, `130` cancelled.

TTY detection: `process.stdin.isTTY && process.stdout.isTTY`.

## 6. Modules

| Module | Responsibility | Pure? |
|---|---|---|
| `src/cli.ts` | entry, parse args, route to command, map errors to exit codes | no |
| `src/args.ts` | `parseArgs` wrapper → typed `CliOptions`, validation | yes |
| `src/i18n.ts` | load `locales/{en,id}.json`, `t(key, vars)`, locale detection | yes (after load) |
| `src/core/registry.ts` | load + validate registry, lookup helpers | yes |
| `src/core/resolve.ts` | superpowers preset/closure, build `InstallPlan` | yes |
| `src/core/download.ts` | fetch with retry/proxy, stream-extract with filter | no |
| `src/core/assemble.ts` | build staged skill folders with license/attribution | no |
| `src/core/install.ts` | conflict detection, commit to targets, dry run report | no |
| `src/core/lockfile.ts` | read / merge / write lockfile | read/write impure, merge pure |
| `src/ui/prompts.ts` | every clack prompt; the only module importing `@clack/prompts` | no |
| `src/ui/format.ts` | summary, notes, list table rendering (returns strings) | yes |
| `src/commands/install.ts` | orchestrates screens 1–7 | no |
| `src/commands/list.ts` | list command | no |

Rule: `core/*` never imports `ui/*`. Prompts are injected into `install.ts` as callbacks so core logic is testable without a TTY. Core errors carry typed `{ code, vars }`, preserving raw causes separately; core never calls `t()`. Only the UI layer translates errors, exactly once. Application-authored failure prose must be locale copy, not an untranslated `{reason}`. Raw OS messages and HTTP codes may remain untranslated in `{reason}`.

Required typed-error mappings:

| Code | Locale key | Variables |
|---|---|---|
| `DOWNLOAD_NOT_FOUND` | `error.downloadNotFound` | `repo` |
| `UPSTREAM_LAYOUT_CHANGED` | `error.upstreamLayoutChanged` | `repo`, `path` |
| `LOCKFILE_READ` | `error.lockfileRead` | `path`, `reason` |
| `LOCKFILE_WRITE` | `error.lockfileWrite` | `path`, `reason` |
| `COPY_FAILED` | `error.copyFailed` | `path`, `reason` |

Other known application failures also use typed codes and localized UI rendering. `CoreError` extends `RuntimeError` with `code` and `vars`; `CoreUsageError` extends `UsageError` for unknown packs/skills. `src/ui/errors.ts` maps codes to locale keys. Aggregate errors render each underlying failure separately. Network request/stream and empty-body failures have their own localized codes; raw causes stay separate. Path safety, staging, registry, lockfile validation, and invalid installer inputs also have localized typed codes. `error.partialInstall` is the post-mutation context, not a replacement for the underlying typed error. Never wrap an already rendered download error in another `error.download` message.

## 7. `list --json` output

```json
{
  "packs": [
    {
      "id": "superpowers",
      "name": "Superpowers",
      "repo": "obra/superpowers",
      "ref": "22f0b463e7a5e579904dd6211a520321035526f7",
      "skillCount": 15,
      "installed": { "ref": "22f0b463e7a5e579904dd6211a520321035526f7", "targets": [".agents/skills"], "skills": ["…"] }
    }
  ]
}
```
`installed` is `null` when the pack is not in the lockfile.

## 8. Tests (minimum for v1)

| Test | What it proves |
|---|---|
| `registry.test.ts` | invariants in §3.1 hold for the shipped `registry.json`; JSON Schema validates |
| `resolve.test.ts` | the three expected closures in §4.1; unknown names throw |
| `i18n.test.ts` | `en.json` and `id.json` have identical key sets; every `{var}` used in en exists in id |
| `lockfile.test.ts` | merge rules in §3.3 |
| `args.test.ts` | flag parsing, `--yes` without `--packs` → exit-2 error |
| `install.integration.test.ts` | builds a tarball fixture in `tests/fixtures`, mocks fetch, installs into a temp cwd for both targets, checks files, license copies, attribution, lockfile, and conflict skip with `--yes` |
| `download.test.ts` | rejects `..` and absolute entries; retry on 503 then success; no retry on 404 |

Additional required regression checks:

- First SIGINT during commit completes planned copies and lockfile, prints `commit.finishing` then `commit.finishedAfterCancel`, cleans staging, and exits 130.
- Second SIGINT during commit prints `commit.forcedExit` with completed destinations, finishes the in-flight skill, stops before the next skill, records completed copies in the lockfile, cleans staging, and exits 130. A lockfile failure is reported without retry; further signals do not bypass cleanup.
- SIGINT during download exits 130 with unchanged cwd and no staging directory left in the test's isolated temp root. Include a real-PTY check sending `\x03`; `node-pty` is allowed as a devDependency.
- Failed overwrite removal after partial mutation prints `error.partialInstall`, never `error.nothingWritten`, even before the first copy callback.
- Indonesian rendered download-not-found, lockfile-write, and copy failures contain no English application copy.
- `--lang id --unknown` and `--lang=id --target` produce Indonesian parser errors.

CI tests Node 22 and 24 on Ubuntu and Windows. Network registry validation remains conditional on `registry.json` changes.

`scripts/validate-registry.ts` (network, not part of `npm test`): downloads each pinned tarball and asserts every skill path has `SKILL.md` and every license file exists. Runs in `prepublishOnly` and in CI on PRs that touch `registry.json`.

## 9. Known limitations (document in README)

- Superpowers skills reference each other as `superpowers:<name>`; installed as plain folders the names are unprefixed. Agents generally resolve this, but it is upstream content and is not rewritten.
- Superpowers' session-start hook is not installed.
- Caveman Cloud skills and `cavecrew` are excluded.
- REA requires its own CLI/MCP; UI/UX Pro Max scripts require Python 3.
- No `update`/`remove` in v1; re-running install with `--force` acts as an update.
