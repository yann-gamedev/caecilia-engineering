<div align="center">

# caecilia-engineering

**Curated agent-skill packs for your project, installed with one command.**

Pick packs in an English / Bahasa Indonesia terminal installer and get their skills in `.agents/skills/`, `.claude/skills/`, or both.

[![npm version](https://img.shields.io/npm/v/caecilia-engineering?color=cb3837&logo=npm)](https://www.npmjs.com/package/caecilia-engineering)
[![npm downloads](https://img.shields.io/npm/dm/caecilia-engineering?color=cb3837)](https://www.npmjs.com/package/caecilia-engineering)
[![CI](https://github.com/yann-gamedev/caecilia-engineering/actions/workflows/ci.yml/badge.svg)](https://github.com/yann-gamedev/caecilia-engineering/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/node/v/caecilia-engineering?color=339933&logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Quick start](#quick-start) · [Packs](#packs) · [Usage](#usage) · [How it works](#how-it-works) · [Limitations](#known-limitations) · [Bahasa Indonesia](#bahasa-indonesia)

</div>

```text
◆  Pick skill packs  (space to select, enter to continue)
│  ◼ Superpowers     Full dev workflow: brainstorm, plan, TDD, debug, code review
│  ◻ Ponytail        Lazy senior dev mode: smallest change that fully solves the task…
│  ◼ Caveman         Terse, token-saving replies plus focused modes…
│  ◻ UI/UX Pro Max   UI/UX design intelligence… (~11 MB)
│  ◻ Anti Slop       Rules that stop generic AI output…
│  ◼ Unslop          Turns vibecoded, AI-looking UI into a designed interface…
│  ◻ REA             Evidence-first reverse engineering…
│  ◻ Grill Me        Relentless interview that stress-tests a plan…
└
```

## Why

|                        |                                                                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **Curated**            | Standalone skills selected from eight upstream repositories. Service-bound and maintainer-only skills are excluded on purpose. |
| **Bilingual**          | Prompts, hints, and notes in English and Bahasa Indonesia.                                                                     |
| **Clear dependencies** | Pack notes explain Python, separate CLIs, and missing hooks before anything is installed.                                      |
| **Reproducible**       | Every pack is pinned to an exact upstream commit in `registry.json`, so a package version always selects the same files.       |
| **License-aware**      | Upstream license, notice, and attribution files travel with installed skills. Upstream skill content is never rewritten.       |

## Quick start

Requires **Node.js 22+**, npm, and access to GitHub. Works on Windows, macOS, and Linux (plain file copies, no symlinks).

```sh
npx caecilia-engineering
```

1. Choose a language, a target, and your packs.
2. Review the dependency notes, then confirm.
3. Ask your agent: `list the skills you can use`.

| Target      | Flag                        | Skill directory        |
| ----------- | --------------------------- | ---------------------- |
| Universal   | `--target agents` (default) | `.agents/skills/`      |
| Claude Code | `--target claude`           | `.claude/skills/`      |
| Both        | `--target both`             | Both directories above |

Paths are relative to the project directory (`--cwd`, current directory by default). There is no global install mode. Agent support for discovering and running individual skills varies.

## Packs

Counts are curated skills, not every skill in the upstream repository. Exact commits and license links are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

| ID              | Pack / upstream                                                          | Skills | What it does                                                                       | License    |
| --------------- | ------------------------------------------------------------------------ | -----: | ---------------------------------------------------------------------------------- | ---------- |
| `superpowers`   | [Superpowers](https://github.com/obra/superpowers)                       |     15 | Development workflow: brainstorming, planning, TDD, debugging, review.             | MIT        |
| `ponytail`      | [Ponytail](https://github.com/DietrichGebert/ponytail)                   |      6 | Smallest complete change, plus audit, review, debt, and gain modes.                | MIT        |
| `caveman`       | [Caveman](https://github.com/juliusbrussee/caveman)                      |     16 | Terse replies and focused patch, refactor, and migration modes.                    | Apache-2.0 |
| `ui-ux-pro-max` | [UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) |      7 | UI/UX styles, palettes, fonts, design systems, banners, and slides (~11 MB).       | MIT        |
| `anti-slop`     | [Anti Slop](https://github.com/miqdadbadjuber/anti-slop)                 |      7 | Rules against generic AI output in comments, copy, UI, accessibility, and mobile.  | MIT        |
| `unslop`        | [Unslop](https://github.com/heydamir/unslop)                             |      1 | Redesign AI-looking UI with its own character.                                     | CC-BY-4.0  |
| `rea`           | [REA](https://github.com/morluto/rea)                                    |      1 | Evidence-first reverse engineering of binaries, APKs, Electron apps, and websites. | MIT        |
| `grill-me`      | [Grill Me](https://github.com/mattpocock/skills)                         |      2 | Interview and stress-test a plan before committing to it.                          | MIT        |

<details>
<summary><b>Pack requirements and notes</b></summary>

- **Superpowers:** no session-start hook is installed.
- **Caveman:** Cloud skills and `cavecrew` are excluded; `caveman-stats` works only in Claude Code.
- **UI/UX Pro Max:** search scripts need Python 3 (`python`, `python3`, or `py -3`); no pip packages required.
- **REA:** install the [REA CLI/MCP](https://github.com/morluto/rea) separately.
- **UI packs overlap by design:** UI/UX Pro Max supplies design intelligence, Anti Slop supplies output rules, and Unslop focuses on redesign. Selecting more than one is allowed.

</details>

<details>
<summary><b>Superpowers: presets and individual skills</b></summary>

Only Superpowers supports individual skill selection; other packs install all their curated skills.

| Preset    | Contents                                                               |
| --------- | ---------------------------------------------------------------------- |
| `full`    | All 15 skills.                                                         |
| `core`    | Brainstorm, plan, and execute; expands to 9 skills after dependencies. |
| `quality` | TDD, debugging, verification, and code review; 5 skills.               |
| Custom    | Pick skills interactively, or pass comma-separated names.              |

Required dependencies are expanded transitively and shown in the interactive summary. `--yes` skips that summary; use `--dry-run` to see every planned destination. For example, `writing-skills` also installs `test-driven-development`.

</details>

## Usage

`install` is the default command; spelling it out is also supported.

```sh
# Non-interactive install (--packs is required with --yes)
npx caecilia-engineering --lang en --target agents --packs caveman,grill-me --yes

# Superpowers core preset into both targets
npx caecilia-engineering --packs superpowers --superpowers core --target both --yes

# Individual Superpowers skills; required sub-skills are added automatically
npx caecilia-engineering --packs superpowers --superpowers writing-skills --yes

# Preview every pack without writing to the project (still downloads from GitHub)
npx caecilia-engineering --dry-run --lang en --target both --packs all --superpowers core --yes

# Inspect available packs and lockfile records
npx caecilia-engineering list
npx caecilia-engineering list --json

# Install into another project directory
npx caecilia-engineering --cwd ./my-project --packs unslop --yes
```

<details>
<summary><b>All flags</b></summary>

| Flag                              | Meaning                                                                                                                |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `--lang <en\|id>`                 | Interface language; defaults from system locale (`id` for Indonesian, otherwise `en`).                                 |
| `--target <agents\|claude\|both>` | Destination; defaults to `agents` with `--yes`.                                                                        |
| `--packs <ids>`                   | Comma-separated pack IDs, or `all`. Required with `--yes`.                                                             |
| `--superpowers <value>`           | `full`, `core`, `quality`, or comma-separated Superpowers skill names; defaults to `full` with `--yes`.                |
| `-y`, `--yes`                     | Accept defaults and skip confirmation prompts. Does not overwrite existing skill folders unless `--force` is supplied. |
| `--force`                         | Overwrite existing skill folders without asking. Replaces the entire destination skill folder.                         |
| `--dry-run`                       | Download, stage, detect conflicts, and report planned writes, overwrites, or skips without writing to the project.     |
| `--cwd <dir>`                     | Project directory; defaults to the current directory.                                                                  |
| `--json`                          | Machine-readable output for `list`.                                                                                    |
| `-h`, `--help`                    | Show usage; help text is English-only in v1.                                                                           |
| `-v`, `--version`                 | Show version.                                                                                                          |

Without `--yes`, missing selections are prompted for. Installation needs an interactive terminal on both stdin and stdout unless `--yes` is passed. `list`, `--help`, and `--version` do not.

**Exit codes:** `0` success (including dry runs and all-skipped installs), `1` runtime failure, `2` invalid usage or missing interactive terminal, `130` cancellation.

</details>

## How it works

```mermaid
flowchart LR
    A[Choose language,<br/>target, packs] --> B[Review summary<br/>and notes]
    B --> C[Download pinned<br/>GitHub tarballs]
    C --> D[Stage in OS<br/>temp folder]
    D --> E{Existing<br/>folder?}
    E -- skip / overwrite --> F[Copy skills +<br/>license files]
    F --> G[Write lockfile]
    G --> H[Clean up temp]
```

Skill files are downloaded at install time from GitHub tarballs at pinned commits; they are not bundled in the npm package. A download failure aborts before the project is touched. **Dry runs also download and stage files**, so they need network access and temporary disk space, but write no project files.

<details>
<summary><b>Conflicts</b></summary>

For an existing destination folder, interactive mode offers skip, overwrite, skip all, or overwrite all. The default is skip for your own folders and overwrite for skills recorded as installed by this tool. Non-interactive mode skips conflicts and warns unless `--force` is supplied.

</details>

<details>
<summary><b>Lockfile</b></summary>

The lockfile is always `.agents/caecilia-engineering.lock.json`, including for Claude-only installations. It records repository, pinned ref, license, installation timestamp, targets, and skills actually written; skipped conflicts add no new skill records.

Untouched packs are preserved. Reinstalling a pack replaces its metadata while merging old and new targets and skill names as unions. **v1 stores one union skill list per pack, not a per-target mapping**; `list` reports lockfile records, not an audit of files on disk.

</details>

<details>
<summary><b>Cancellation (Ctrl+C) and failures</b></summary>

Before commit, Ctrl+C cancels with exit code 130 and writes nothing to the project. Commit begins immediately before the first project directory creation, removal, or copy.

From that boundary, the first Ctrl+C is deferred: the installer finishes copies and the lockfile, cleans temporary files, then exits 130. A second Ctrl+C stops before the next skill; the current skill may finish. Fully written skills are recorded in the lockfile before cleanup and exit 130. A failed lockfile write is reported without retry. Further Ctrl+C presses never bypass cleanup; there is no hard-exit shortcut in v1.

There are no backup or restore copies. After commit starts, errors can leave completed or partially changed destinations; the installer lists fully written skills and reports partial installation, and never claims the project is untouched. Without a cancellation request, runtime failures exit 1; with one, they are reported before exit 130. Check reported errors, project files, and the lockfile before retrying.

</details>

<details>
<summary><b>Network and privacy</b></summary>

- Honors `HTTPS_PROXY` / `HTTP_PROXY` for GitHub downloads.
- Optional `GITHUB_TOKEN` is sent as a Bearer token for downloads. Set it through your shell or CI environment; do not commit credentials.
- No telemetry. The installer makes no network calls other than GitHub tarball downloads; npm/npx may separately access the npm registry to fetch the CLI.
- No offline installation in v1. Hooks, MCP servers, subagent definitions, and upstream CLIs are not installed.

</details>

## Known limitations

- Superpowers skills reference each other as `superpowers:<name>`, but installed folders are unprefixed. Agents generally resolve this; upstream content is not rewritten.
- Superpowers' session-start hook is not installed, so `using-superpowers` is not loaded automatically. Ask your agent to use it or reference it in `AGENTS.md`.
- Caveman Cloud skills (`setup`, `discover`, `manage`, `optimize`, `learn`) and `cavecrew` are excluded. `cavecrew` needs subagent definitions that this installer does not supply.
- REA needs its own [CLI/MCP](https://github.com/morluto/rea); UI/UX Pro Max scripts need Python 3. This installer copies skills, not those runtimes.
- No `update`, `remove`, or `doctor` commands in v1. Re-running with `--force` updates to the commits pinned in the CLI's registry, not to upstream HEAD. It overwrites local skill-folder changes and does not remove old skills.

## Licenses

This tool's own code is [MIT licensed](LICENSE), copyright 2026 Chris. Upstream skills keep their own licenses; the tool's MIT license does not replace them.

Each installed skill receives its upstream license files (including Caveman's `NOTICE`). Unslop also receives `ATTRIBUTION.md` for CC BY 4.0. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for repositories, full pinned commits, license links, and attribution. Upstream skill files are copied unmodified.

## Bahasa Indonesia

`caecilia-engineering` memasang pack skill agent pilihan ke folder project, bukan secara global. Butuh Node.js 22 atau lebih baru dan koneksi ke GitHub.

```sh
npx caecilia-engineering --lang id
npx caecilia-engineering --lang id --target agents --packs caveman,unslop --yes
```

Pilih bahasa, tujuan, dan pack, lalu periksa catatan kebutuhan sebelum memasang. Untuk mode non-interaktif, `--yes` wajib disertai `--packs`. Konflik dilewati kecuali memakai `--force`, yang menimpa seluruh folder skill. `--dry-run` tetap mengunduh, tetapi tidak menulis ke project. Tidak ada telemetri. Lisensi upstream ikut disalin; lihat [batasan](#known-limitations) dan [lisensi](#licenses) di atas.

---

<div align="center">

Made by [Chris](https://github.com/yann-gamedev) · If this saves you time, a ⭐ helps others find it.

</div>
