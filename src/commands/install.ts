import { relative } from "node:path";
import type { CliOptions } from "../args.js";
import { install, type CommitState } from "../core/install.js";
import { getPack } from "../core/registry.js";
import { resolvePack } from "../core/resolve.js";
import { readLockfile } from "../core/lockfile.js";
import { CancelError } from "../errors.js";
import { detectLocale, t } from "../i18n.js";
import type { InstallPlan, Lang, Registry, TargetDir } from "../types.js";
import { done, dryRunAction, notes, summary } from "../ui/format.js";
import * as ui from "../ui/prompts.js";

export async function installCommand(
  options: CliOptions,
  registry: Registry,
  version: string,
  signal: AbortSignal,
  setLang: (lang: Lang) => void,
  commit: CommitState = { projectMutated: false, written: [], signals: 0 },
): Promise<number> {
  const lang = options.lang ?? (await ui.language(detectLocale()));
  setLang(lang);
  signal.throwIfAborted();
  ui.intro(lang, version);
  const target = options.target ?? (await ui.target(lang));
  const ids = options.packs ?? (await ui.packs(lang, registry));
  let selection = options.superpowers;
  if (ids.includes("superpowers") && selection === undefined)
    selection = await ui.superpowers(lang, getPack(registry, "superpowers"));
  const targets: TargetDir[] =
    target === "both"
      ? [".agents/skills", ".claude/skills"]
      : [target === "claude" ? ".claude/skills" : ".agents/skills"];
  const plan: InstallPlan = {
    lang,
    cwd: options.cwd,
    targets,
    items: registry.packs
      .filter((pack) => ids.includes(pack.id))
      .map((pack) => resolvePack(pack, selection ?? "full")),
    force: options.force,
    dryRun: options.dryRun,
    interactive: !options.yes,
  };
  if (!options.yes) {
    ui.note(summary(plan), t(lang, "summary.title"));
    if (!(await ui.confirm(lang))) throw new CancelError();
  }
  const lock = await readLockfile(plan.cwd);
  let progress: ReturnType<typeof ui.progress> | undefined;
  let writing = false;
  try {
    const result = await install(plan, registry, version, {
      signal,
      commit,
      onDownloadStart: (pack) => {
        progress = ui.progress(lang, pack);
      },
      onDownloadDone: () => {
        progress?.done();
        progress = undefined;
      },
      onDownloadError: (_pack, error) => {
        progress?.fail(
          t(lang, "error.download", {
            repo: _pack.repo,
            reason: error instanceof Error ? error.message : String(error),
          }),
        );
        progress = undefined;
      },
      onSkippedLinks: (pack) =>
        ui.warn(t(lang, "warning.links", { pack: pack.name })),
      prompt: (conflict) =>
        ui.conflict(
          lang,
          conflict,
          plan.cwd,
          lock?.packs[conflict.pack.id]?.ref,
        ),
      onAction: (action) => {
        if (plan.dryRun) console.log(dryRunAction(lang, action, plan.cwd));
      },
      onSkipped: (action) =>
        ui.warn(
          t(lang, "conflict.skippedWarn", {
            path: relative(plan.cwd, action.destination).replaceAll("\\", "/"),
          }),
        ),
      copy: async (source, destination) => {
        writing = true;
        const { cp } = await import("node:fs/promises");
        await cp(source, destination, { recursive: true, dereference: false });
      },
    });
    // Staging is already removed here (withDownloads finally).
    if (commit.signals === 1) {
      ui.warn(t(lang, "commit.finishedAfterCancel"));
      return 130;
    }
    if (commit.signals > 1) return 130;
    if (plan.dryRun) ui.outro(t(lang, "dryRun.notice"));
    else {
      ui.note(done(plan, result.actions));
      const text = notes(plan);
      if (text) ui.note(text, t(lang, "done.notes"));
      ui.outro(t(lang, "done.next"));
    }
    return 0;
  } catch (error) {
    // Before the boundary a cancel writes nothing; after it, signals never abort.
    if (
      !commit.projectMutated &&
      (error instanceof CancelError || signal.aborted)
    )
      throw new CancelError();
    ui.error(
      t(lang, "error.runtime", {
        reason: error instanceof Error ? error.message : String(error),
      }),
    );
    if (!writing) {
      ui.warn(t(lang, "error.nothingWritten"));
      ui.warn(t(lang, "error.networkHint"));
    } else ui.warn(t(lang, "error.partial"));
    return commit.signals ? 130 : 1;
  }
}
