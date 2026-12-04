import { cp, lstat, mkdir, rm } from "node:fs/promises";
import { dirname, isAbsolute } from "node:path";
import { CoreError, rawReason } from "../errors.js";
import type {
  InstallPlan,
  LockedPack,
  Lockfile,
  Registry,
  TargetDir,
} from "../types.js";
import { assemble, type AssembledSkill } from "./assemble.js";
import { withDownloads, type DownloadOptions } from "./download.js";
import { mergeLockfile, readLockfile, writeLockfile } from "./lockfile.js";
import { isMissing, safePath } from "./paths.js";

export type ConflictChoice = "skip" | "overwrite" | "skipAll" | "overwriteAll";
export interface InstallAction extends AssembledSkill {
  target: TargetDir;
  destination: string;
  action: "write" | "overwrite" | "skip";
}
export interface Conflict extends AssembledSkill {
  destination: string;
  ours: boolean;
  defaultChoice: "skip" | "overwrite";
}
// Shared with cli.ts, which owns SIGINT handling (SPEC §4.4).
export interface CommitState {
  /** projectMutated: set right before the first project mkdir/rm/cp. */
  projectMutated: boolean;
  /** Fully written destinations relative to cwd, e.g. ".agents/skills/design". */
  written: string[];
  /** SIGINTs received after the boundary; 2+ stops before the next skill. */
  signals: number;
}
export interface InstallOptions extends DownloadOptions {
  commit?: CommitState;
  prompt?: (conflict: Conflict) => Promise<ConflictChoice>;
  onAction?: (action: InstallAction) => void;
  onSkipped?: (action: InstallAction) => void;
  // Injected copy makes disk/permission failures testable without OS-specific setup.
  copy?: (source: string, destination: string) => Promise<void>;
}

export async function install(
  plan: InstallPlan,
  registry: Registry,
  version: string,
  options: InstallOptions = {},
): Promise<{ actions: InstallAction[]; lockfile: Lockfile | undefined }> {
  if (!isAbsolute(plan.cwd))
    throw new CoreError("INVALID_CWD", { path: plan.cwd });
  const old = await readLockfile(plan.cwd);
  return withDownloads(
    plan,
    version,
    async (downloads) => {
      options.signal?.throwIfAborted();
      const assembled = await assemble(plan, downloads);
      const actions: InstallAction[] = [];
      let all: "skip" | "overwrite" | undefined;
      // Resolve all prompts before copying so prompt cancellation writes nothing.
      for (const target of plan.targets) {
        if (target !== ".agents/skills" && target !== ".claude/skills")
          throw new CoreError("INVALID_TARGET", { path: target });
        for (const entry of assembled) {
          const destination = await safePath(
            plan.cwd,
            `${target}/${entry.skill.name}`,
          );
          const exists = await lstat(destination)
            .then(() => true)
            .catch((error: unknown) => {
              if (!isMissing(error)) throw error;
              return false;
            });
          let action: InstallAction["action"] = "write";
          if (exists) {
            if (plan.force) action = "overwrite";
            else if (!plan.interactive) action = "skip";
            else if (all) action = all;
            else {
              if (!options.prompt)
                throw new CoreError("MISSING_CONFLICT_PROMPT");
              const ours =
                old?.packs[entry.pack.id]?.skills.includes(entry.skill.name) ??
                false;
              const choice = await options.prompt({
                ...entry,
                destination,
                ours,
                defaultChoice: ours ? "overwrite" : "skip",
              });
              if (
                !["skip", "overwrite", "skipAll", "overwriteAll"].includes(
                  choice,
                )
              )
                throw new CoreError("INVALID_CONFLICT_CHOICE");
              if (choice === "skipAll") all = "skip";
              if (choice === "overwriteAll") all = "overwrite";
              action =
                choice === "skip" || choice === "skipAll"
                  ? "skip"
                  : "overwrite";
            }
          }
          const resolved = { ...entry, target, destination, action };
          actions.push(resolved);
          options.onAction?.(resolved);
          if (action === "skip" && !plan.interactive)
            options.onSkipped?.(resolved);
        }
      }
      options.signal?.throwIfAborted();
      if (plan.dryRun) return { actions, lockfile: old };

      // No backups: past the boundary, cancellation is deferred, not rolled back.
      const commit = options.commit ?? {
        projectMutated: false,
        written: [],
        signals: 0,
      };
      const updates: Record<string, LockedPack> = {};
      let failure: unknown;
      let failedPath = "";
      try {
        for (const action of actions) {
          if (commit.signals >= 2) break;
          if (action.action === "skip") continue;
          failedPath = `${action.target}/${action.skill.name}`;
          const destination = await safePath(
            plan.cwd,
            `${action.target}/${action.skill.name}`,
          );
          if (commit.signals >= 2) break;
          if (!commit.projectMutated) {
            // Commit boundary: no await between the last abort check and mkdir.
            options.signal?.throwIfAborted();
            commit.projectMutated = true;
          }
          await mkdir(dirname(destination), { recursive: true });
          if (action.action === "overwrite")
            await rm(destination, { recursive: true, force: true });
          if (options.copy) await options.copy(action.source, destination);
          else
            await cp(action.source, destination, {
              recursive: true,
              dereference: false,
            });
          commit.written.push(`${action.target}/${action.skill.name}`);
          const update = (updates[action.pack.id] ??= {
            repo: action.pack.repo,
            ref: action.pack.ref,
            license: action.pack.license.spdx,
            installedAt: new Date().toISOString(),
            targets: [],
            skills: [],
            ...(plan.items.find((item) => item.pack === action.pack)?.presetId
              ? {
                  preset: plan.items.find((item) => item.pack === action.pack)!
                    .presetId!,
                }
              : {}),
          });
          if (!update.targets.includes(action.target))
            update.targets.push(action.target);
          if (!update.skills.includes(action.skill.name))
            update.skills.push(action.skill.name);
        }
      } catch (cause) {
        if (!commit.projectMutated) throw cause;
        failure =
          cause instanceof CoreError
            ? cause
            : new CoreError(
                "COPY_FAILED",
                { path: failedPath, reason: rawReason(cause) },
                { cause },
              );
      }
      const lockfile = Object.keys(updates).length
        ? mergeLockfile(old, updates, registry, version)
        : old;
      if (lockfile && Object.keys(updates).length) {
        try {
          await writeLockfile(plan.cwd, lockfile);
        } catch (cause) {
          if (failure) throw new AggregateError([failure, cause]);
          throw cause;
        }
      }
      if (failure) throw failure;
      return { actions, lockfile };
    },
    options,
  );
}
