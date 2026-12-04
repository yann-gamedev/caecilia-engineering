# DESIGN — CLI experience

Terminal UI built with `@clack/prompts` + `picocolors`. This file defines the flow, every screen, and all user-facing strings in both languages. **Do not invent new copy**: if a string is missing here, add it to both locale files and to this document in the same change.

## 1. Principles

- One question per screen. Short labels, the detail goes in the hint.
- Defaults are the safe choice (Universal target, confirm = Yes, conflict = skip in non-interactive mode).
- Never surprise the user: anything auto-added or skipped is shown before files are written.
- Same structure in both languages; Indonesian copy is natural, not word-for-word.
- Colors: cyan for headings/paths, green for success, yellow for warnings, red for errors, dim for hints. Must stay readable with `NO_COLOR=1`.
- No emoji in prompts. One symbol set from clack (◆ ◇ │ └) is enough.

## 2. Flow

```
start
 ├─ parse flags ──(invalid)──▶ print error + usage, exit 2
 ├─ non-TTY and no --yes ────▶ print hint, exit 2
 ├─ [1] Language            (skip if --lang)
 ├─ intro banner
 ├─ [2] Target              (skip if --target)
 ├─ [3] Packs               (skip if --packs)
 ├─ [4] Superpowers preset  (only if superpowers selected; skip if --superpowers)
 │    └─ [4b] Custom skills (only if preset = custom)
 ├─ [5] Summary + confirm   (skip if --yes)
 ├─ download & stage (output-only progress per repo)
 ├─ [6] Conflicts           (only if existing folders; per folder)
 ├─ commit boundary: projectMutated = true before first project mkdir/rm/cp
 ├─ copy to target(s), write lockfile (SIGINT deferred; second SIGINT stops before next skill)
 └─ [7] Done + notes        outro
```

Cancellation has two phases:

1. **Before commit:** Ctrl+C during prompts, download, staging, or conflict resolution prints `cancel`, removes staging in `finally`, and exits 130. Nothing is written to the project. Dry runs never cross the commit boundary.
2. **During commit:** Commit begins immediately before the first `mkdir`/`rm`/`cp` inside the project's cwd, including parent creation for the lockfile. Set `projectMutated = true` at that boundary. The first SIGINT prints `commit.finishing` once and is deferred: finish copying and write the lockfile, remove staging in `finally`, then print `commit.finishedAfterCancel` and exit 130. Do not print the pre-commit `cancel` message.
3. **Second SIGINT during commit:** Print `commit.forcedExit` with the skills fully written so far, stop before the next skill, and allow the in-flight skill operation to finish. Record any skill whose copy finishes successfully, including the in-flight skill. Write/merge the lockfile once for fully written skills; if the write is already in progress, let it finish. If lockfile writing fails, append the rendered `error.lockfileWrite` message to the cancellation report; do not retry. Remove staging in `finally`, then exit 130. No third-Ctrl+C hard exit in v1; further SIGINTs do not bypass finalization or cleanup.

`{skills}` in cancellation and partial-install messages lists fully written destinations relative to cwd (for example `.agents/skills/design`), distinguishing both targets. Use `[]` when none completed. An incomplete or partially deleted destination is not counted as fully written; the partial-install warning still applies. On a commit error, render the typed error and `error.partialInstall`, never `error.nothingWritten`. An ordinary runtime failure exits 1; if SIGINT was requested, retain exit 130 and report the failure rather than claim installation finished. `commit.finishedAfterCancel` is printed only after successful deferred completion. Staging is always removed in `finally` on every path.

`--help`, `--version`, and read-only `list` bypass installer prompts and the non-TTY guard. With `--yes`, omit summary/confirmation; dry runs still print every planned action. `\\n` in the string table denotes a newline; `\\|` denotes a literal pipe.

## 3. Screens

### [1] Language

```
◆  Choose language / Pilih bahasa
│  ● English
│  ○ Bahasa Indonesia
└
```
Always bilingual (language not chosen yet). Preselect Indonesia when locale starts with `id`.

### Intro

```
┌  caecilia-engineering v1.0.0
│  Curated agent skills for your project
```

### [2] Target

```
◆  Where should the skills go?
│  ● Universal          .agents/skills/   (Codex, Cursor, Gemini CLI, and others)
│  ○ Claude Code        .claude/skills/
│  ○ Both
└
```

### [3] Packs

```
◆  Pick skill packs  (space to select, enter to continue)
│  ◻ Superpowers     Full dev workflow: brainstorm, plan, TDD, debug, code review
│  ◻ Ponytail        Lazy senior dev mode: smallest change that fully solves the task…
│  ◻ Caveman         Terse, token-saving replies plus focused modes…
│  ◻ UI/UX Pro Max   UI/UX design intelligence… (~11 MB)
│  ◻ Anti Slop       Rules that stop generic AI output…
│  ◻ Unslop          Turns vibecoded, AI-looking UI into a designed interface…
│  ◻ REA             Evidence-first reverse engineering…
│  ◻ Grill Me        Relentless interview that stress-tests a plan…
└
```
Order = order in `registry.json`. Descriptions come from the registry, not the locale files. Required: at least one.

### [4] Superpowers preset

```
◆  Superpowers: which skills?
│  ● Full workflow (all 15 skills)
│  ○ Core: brainstorm → plan → execute
│  ○ Quality only: TDD, debugging, verification, review
│  ○ Choose individually
└
```

### [4b] Superpowers custom

Multiselect of 15 skills; hint = first sentence of the skill's purpose (hard-coded short hints in locale files, key `sp.skill.<name>`). Required: at least one.

### [5] Summary + confirm

```
◇  Summary
│  Target    .agents/skills/
│
│  Superpowers   9 skills  (Core)
│    + added automatically: subagent-driven-development, using-git-worktrees,
│      test-driven-development, verification-before-completion,
│      finishing-a-development-branch  (needed by the skills you chose)
│  Caveman      16 skills
│    ! Caveman Cloud skills and 'cavecrew' are not installed.
│  REA           1 skill
│    ! Install the REA CLI/MCP separately: https://github.com/morluto/rea
│
│  Total: 26 skills from 3 packs
◆  Install now?
│  ● Yes / ○ No
```
Notes (`!`) come from `registry.json` `notes`, shown in yellow.

### Download

One output-only progress line per repository using `download.start`, followed by `download.done` on success. Progress never reads stdin, changes raw mode, or calls `process.exit`. SIGINT handling belongs solely to `cli.ts`; pre-commit cancellation aborts the download and waits for staging cleanup.
On failure after retries, render the typed download error once, then the error screen. Never nest one "Download failed" message inside another.

### [6] Conflict (per existing folder)

```
◆  .agents/skills/design already exists.
│  ● Skip (keep yours)
│  ○ Overwrite
│  ○ Skip all remaining conflicts
│  ○ Overwrite all remaining conflicts
└
```
If the folder was installed earlier by this tool (found in lockfile, same pack), the message is instead: `design is already installed from UI/UX Pro Max (16ee3db).` with default **Overwrite**.

### [7] Done

```
◇  Installed 26 skills into .agents/skills/
│
│  Notes
│  • REA: Install the REA CLI/MCP separately: https://github.com/morluto/rea
│  • Caveman: 'caveman-stats' only works in Claude Code.
│
└  Done. Ask your agent: "list the skills you can use".
```

### Commit cancellation

After the first SIGINT during commit, show `commit.finishing` while work continues. After successful copy, lockfile write, and cleanup, show `commit.finishedAfterCancel` instead of the normal success outro; exit 130.

After the second SIGINT, show `commit.forcedExit` immediately with the completed destinations at that moment. Finish any in-flight skill, stop before the next one, write the lockfile for completed copies, and clean up before exiting 130. If lockfile writing fails, include `error.lockfileWrite` in the cancellation report without retrying. Any post-boundary failure also shows `error.partialInstall` with the final completed list. No cancellation message promises unchanged project state after the boundary.

### Error

```
■  Download failed: juliusbrussee/caveman (HTTP 503)
│  Nothing was written to your project.
│  Check your connection or set HTTPS_PROXY, then run the command again.
└
```

Before commit, failures may show `error.nothingWritten`. After `projectMutated` becomes true, show `error.partialInstall` instead, even if no skill finished or deletion failed before copying. List only fully written destinations; incomplete folders may remain. Application-owned errors are translated from typed `{ code, vars }` at the UI boundary. Raw OS messages and HTTP codes may appear untranslated in `{reason}`; application-authored prose must not.

### `list`

```
caecilia-engineering — packs

  Superpowers     installed  .agents/skills  22f0b46  (9/15 skills)
  Ponytail        —
  Caveman         installed  .agents/skills  41d4d9a  (16 skills)
  …
```
With `--json`: machine-readable object (see SPEC §7).

## 4. String table

Keys are flat, dot-separated. Both files must contain exactly the same keys (enforced by a test). `{x}` = interpolation.

| Key | en | id |
|---|---|---|
| `lang.prompt` | Choose language / Pilih bahasa | Choose language / Pilih bahasa |
| `intro.tagline` | Curated agent skills for your project | Skill agent pilihan untuk project kamu |
| `target.prompt` | Where should the skills go? | Skill mau dipasang di mana? |
| `target.agents` | Universal | Universal |
| `target.agents.hint` | .agents/skills/ (Codex, Cursor, Gemini CLI, and others) | .agents/skills/ (Codex, Cursor, Gemini CLI, dan lainnya) |
| `target.claude` | Claude Code | Claude Code |
| `target.claude.hint` | .claude/skills/ | .claude/skills/ |
| `target.both` | Both | Keduanya |
| `packs.prompt` | Pick skill packs (space to select, enter to continue) | Pilih pack skill (spasi untuk memilih, enter untuk lanjut) |
| `packs.required` | Pick at least one pack. | Pilih minimal satu pack. |
| `sp.prompt` | Superpowers: which skills? | Superpowers: skill yang mana? |
| `sp.custom` | Choose individually | Pilih satu per satu |
| `sp.custom.prompt` | Pick Superpowers skills | Pilih skill Superpowers |
| `summary.title` | Summary | Ringkasan |
| `summary.target` | Target | Tujuan |
| `summary.skills` | {n} skills | {n} skill |
| `summary.skill` | 1 skill | 1 skill |
| `summary.autoAdded` | added automatically: {list} (needed by the skills you chose) | ditambahkan otomatis: {list} (dibutuhkan skill yang kamu pilih) |
| `summary.total` | Total: {skills} skills from {packs} packs | Total: {skills} skill dari {packs} pack |
| `confirm.prompt` | Install now? | Pasang sekarang? |
| `download.start` | Downloading {repo} @ {ref} | Mengunduh {repo} @ {ref} |
| `download.done` | {repo} | {repo} |
| `conflict.exists` | {path} already exists. | {path} sudah ada. |
| `conflict.ours` | {skill} is already installed from {pack} ({ref}). | {skill} sudah terpasang dari {pack} ({ref}). |
| `conflict.skip` | Skip (keep yours) | Lewati (pertahankan milikmu) |
| `conflict.overwrite` | Overwrite | Timpa |
| `conflict.skipAll` | Skip all remaining conflicts | Lewati semua konflik berikutnya |
| `conflict.overwriteAll` | Overwrite all remaining conflicts | Timpa semua konflik berikutnya |
| `conflict.skippedWarn` | Skipped existing {path} (use --force to overwrite). | Melewati {path} yang sudah ada (pakai --force untuk menimpa). |
| `done.installed` | Installed {n} skills into {targets} | {n} skill terpasang di {targets} |
| `done.notes` | Notes | Catatan |
| `done.next` | Done. Ask your agent: "list the skills you can use". | Selesai. Coba tanya agent-mu: "skill apa saja yang bisa kamu pakai?" |
| `dryRun.notice` | Dry run: nothing was written. | Dry run: tidak ada file yang ditulis. |
| `cancel` | Cancelled. Nothing was written. | Dibatalkan. Tidak ada file yang ditulis. |
| `error.download` | Download failed: {repo} ({reason}) | Gagal mengunduh: {repo} ({reason}) |
| `error.nothingWritten` | Nothing was written to your project. | Tidak ada file yang ditulis ke project kamu. |
| `error.networkHint` | Check your connection or set HTTPS_PROXY, then run the command again. | Cek koneksi atau atur HTTPS_PROXY, lalu jalankan perintahnya lagi. |
| `error.noTty` | No interactive terminal detected. Pass --yes with --packs to run non-interactively. | Terminal interaktif tidak terdeteksi. Tambahkan --yes dan --packs untuk mode non-interaktif. |
| `error.unknownPack` | Unknown pack: {id}. Available: {list} | Pack tidak dikenal: {id}. Tersedia: {list} |
| `error.unknownSkill` | Unknown Superpowers skill or preset: {id} | Skill atau preset Superpowers tidak dikenal: {id} |
| `error.invalidArgs` | Invalid arguments. Check --help for usage. | Argumen tidak valid. Lihat cara pakainya lewat --help. |
| `error.invalidOption` | Invalid value for {option}: {value} | Nilai {option} tidak valid: {value} |
| `error.invalidCommand` | Unknown command: {command} | Perintah tidak dikenal: {command} |
| `error.packsRequired` | --packs is required with --yes. | Kalau memakai --yes, tentukan --packs juga. |
| `list.title` | caecilia-engineering — packs | caecilia-engineering — daftar pack |
| `list.installed` | installed | terpasang |
| `list.notInstalled` | — | — |
| `sp.skill.using-superpowers` | Find and use the right skill | Temukan dan pakai skill yang sesuai |
| `sp.skill.brainstorming` | Turn ideas into a clear design | Matangkan ide jadi desain yang jelas |
| `sp.skill.writing-plans` | Break work into actionable steps | Pecah pekerjaan jadi langkah yang bisa dikerjakan |
| `sp.skill.executing-plans` | Carry out a plan with checkpoints | Jalankan rencana dengan pemeriksaan berkala |
| `sp.skill.subagent-driven-development` | Delegate tasks and review results | Bagi tugas ke subagent dan tinjau hasilnya |
| `sp.skill.dispatching-parallel-agents` | Run independent tasks in parallel | Kerjakan tugas terpisah secara paralel |
| `sp.skill.using-git-worktrees` | Isolate work in Git worktrees | Pisahkan pekerjaan dengan Git worktree |
| `sp.skill.finishing-a-development-branch` | Verify and wrap up a branch | Periksa hasil dan tuntaskan branch |
| `sp.skill.test-driven-development` | Write a failing test before code | Tulis tes yang gagal sebelum menulis kode |
| `sp.skill.systematic-debugging` | Find the root cause before fixing | Cari akar masalah sebelum memperbaiki |
| `sp.skill.verification-before-completion` | Check results before claiming success | Buktikan hasil sebelum bilang selesai |
| `sp.skill.requesting-code-review` | Request a focused code review | Minta review kode yang terarah |
| `sp.skill.receiving-code-review` | Assess feedback before making changes | Telaah masukan sebelum mengubah kode |
| `sp.skill.writing-skills` | Write and test reusable skills | Tulis dan uji skill yang bisa dipakai ulang |
| `sp.skill.diagnosing-superpowers` | Diagnose Superpowers workflow problems | Telusuri masalah alur kerja Superpowers |

| `lang.en` | English | English |
| `lang.id` | Bahasa Indonesia | Bahasa Indonesia |
| `intro.title` | caecilia-engineering v{version} | caecilia-engineering v{version} |
| `confirm.yes` | Yes | Ya |
| `confirm.no` | No | Tidak |
| `sp.required` | Pick at least one skill. | Pilih minimal satu skill. |
| `dryRun.write` | Would write {path} | Akan menulis {path} |
| `dryRun.overwrite` | Would overwrite {path} | Akan menimpa {path} |
| `dryRun.skip` | Would skip {path} | Akan melewati {path} |
| `list.count` | {installed}/{total} skills | {installed}/{total} skill |
| `warning.links` | Skipped symbolic or hard links in {pack}. | Tautan simbolis atau hard link di {pack} dilewati. |
| `error.runtime` | Operation failed: {reason} | Proses gagal: {reason} |
| `error.partial` | Installation failed. Completed files may remain; check the lockfile. | Pemasangan gagal. File yang sudah disalin mungkin masih ada; periksa lockfile. |
| `commit.finishing` | Cancellation requested. Finishing installation and writing the lockfile; press Ctrl+C again to stop after the current skill. | Pembatalan diminta. Menuntaskan pemasangan dan penulisan lockfile; tekan Ctrl+C lagi untuk berhenti setelah skill saat ini. |
| `commit.finishedAfterCancel` | Installation and lockfile completed after cancellation was requested. Exiting with code 130. | Pemasangan dan lockfile selesai setelah pembatalan diminta. Keluar dengan kode 130. |
| `commit.forcedExit` | Stopping after the current skill. Fully written so far: {skills}. Recording completed skills in the lockfile and cleaning temporary files before exit 130. | Berhenti setelah skill saat ini. Sudah tersalin lengkap sejauh ini: {skills}. Mencatat skill yang selesai ke lockfile dan membersihkan file sementara sebelum keluar dengan kode 130. |
| `error.partialInstall` | Installation may be incomplete. Fully written skills: {skills}. Other destinations may be partially changed; check project files and the lockfile before retrying. | Pemasangan mungkin belum lengkap. Skill yang sudah tersalin lengkap: {skills}. Lokasi lain mungkin berubah sebagian; periksa file project dan lockfile sebelum mencoba lagi. |
| `error.downloadNotFound` | Repository or pinned commit not found: {repo}. | Repositori atau commit yang ditetapkan tidak ditemukan: {repo}. |
| `error.upstreamLayoutChanged` | Upstream layout changed in {repo}: {path}. | Struktur upstream berubah di {repo}: {path}. |
| `error.lockfileRead` | Could not read lockfile {path}: {reason} | Tidak bisa membaca lockfile {path}: {reason} |
| `error.lockfileWrite` | Could not write lockfile {path}: {reason} | Tidak bisa menulis lockfile {path}: {reason} |
| `error.copyFailed` | Could not install skill at {path}: {reason} | Tidak bisa memasang skill di {path}: {reason} |
| `help.text` | Usage: caecilia-engineering [install] [options]\n       caecilia-engineering list [--lang en\|id] [--json] [--cwd <dir>]\n\nOptions\n  --lang <en\|id>            Interface language\n  --target <agents\|claude\|both>\n  --packs <ids>             Comma-separated pack ids, or "all"\n  --superpowers <value>     Preset id (full\|core\|quality) or comma-separated skill names\n  -y, --yes                 Accept defaults and skip confirmations\n  --force                   Overwrite existing skill folders without asking\n  --dry-run                 Show what would happen, write nothing\n  --cwd <dir>               Project directory (default: current directory)\n  --json                    Machine-readable list output\n  -h, --help\n  -v, --version | Usage: caecilia-engineering [install] [options]\n       caecilia-engineering list [--lang en\|id] [--json] [--cwd <dir>]\n\nOptions\n  --lang <en\|id>            Interface language\n  --target <agents\|claude\|both>\n  --packs <ids>             Comma-separated pack ids, or "all"\n  --superpowers <value>     Preset id (full\|core\|quality) or comma-separated skill names\n  -y, --yes                 Accept defaults and skip confirmations\n  --force                   Overwrite existing skill folders without asking\n  --dry-run                 Show what would happen, write nothing\n  --cwd <dir>               Project directory (default: current directory)\n  --json                    Machine-readable list output\n  -h, --help\n  -v, --version |
| `version.text` | {version} | {version} |
| `registry.validated` | Validated {packs} packs, {skills} skill paths and {licenses} license files at pinned commits. | {packs} pack, {skills} lokasi skill, dan {licenses} file lisensi sudah diperiksa pada commit yang ditetapkan. |

`--help` text is English-only in v1 (flags are English anyway).
| `error.networkRequest` | Network request failed: {reason} | Permintaan jaringan gagal: {reason} |
| `error.networkStream` | Network stream failed: {reason} | Aliran jaringan gagal: {reason} |
| `error.downloadEmptyBody` | Download returned an empty response body. | Unduhan menghasilkan isi respons kosong. |
| `error.invalidDownloadSource` | Invalid download source: {repo}. | Sumber unduhan tidak valid: {repo}. |
| `error.invalidLockfile` | Invalid lockfile contents. | Isi lockfile tidak valid. |
| `error.invalidCwd` | Project cwd must be absolute: {path}. | cwd project harus absolut: {path}. |
| `error.invalidTarget` | Invalid install target: {path}. | Target pemasangan tidak valid: {path}. |
| `error.missingConflictPrompt` | Missing conflict prompt. | Prompt konflik tidak tersedia. |
| `error.invalidConflictChoice` | Invalid conflict choice. | Pilihan konflik tidak valid. |
| `error.unsafeRelativePath` | Unsafe relative path: {path}. | Path relatif tidak aman: {path}. |
| `error.unsafeDestination` | Unsafe destination: {path}. | Lokasi tujuan tidak aman: {path}. |
| `error.missingStagedRepo` | Missing staged repository: {repo}. | Repositori sementara tidak ditemukan: {repo}. |
| `error.invalidDestinationSkill` | Invalid destination skill: {path}. | Skill tujuan tidak valid: {path}. |
| `error.unsafeStagedFile` | Unsafe staged file: {path}. | File sementara tidak aman: {path}. |
| `error.attributionCollision` | Attribution collision: {path}. | Benturan atribusi: {path}. |
| `error.invalidRegistry` | Invalid registry field: {path}. | Kolom registry tidak valid: {path}. |
| `error.registryRead` | Could not load registry: {reason} | Tidak bisa memuat registry: {reason} |
