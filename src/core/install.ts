import {
  cp,
  lstat,
  mkdir,
  readFile,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { CancelError, RuntimeError } from "../errors.js";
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
export interface InstallOptions extends DownloadOptions {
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
    throw new RuntimeError("Project cwd must be absolute");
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
          throw new RuntimeError("Invalid install target");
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
                throw new RuntimeError("Missing conflict prompt");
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
                throw new RuntimeError("Invalid conflict choice");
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

      // Cancellation only: back up overwritten folders and lockfile before mutation.
      const backups = new Map<string, string>();
      const changed: string[] = [];
      const createdDirs: string[] = [];
      const lockPath = await safePath(
        plan.cwd,
        ".agents/caecilia-engineering.lock.json",
      );
      const lockBytes = await readFile(lockPath).catch((error: unknown) => {
        if (!isMissing(error)) throw error;
        return undefined;
      });
      for (const action of actions) {
        if (action.action === "skip") continue;
        let dir = dirname(action.destination);
        while (dir !== plan.cwd) {
          if (
            !(await lstat(dir).catch(() => undefined)) &&
            !createdDirs.includes(dir)
          )
            createdDirs.push(dir);
          dir = dirname(dir);
        }
        if (action.action === "overwrite") {
          const backup = join(downloads.root, `backup-${backups.size}`);
          await cp(action.destination, backup, {
            recursive: true,
            dereference: false,
          });
          backups.set(action.destination, backup);
        }
      }
      const agents = join(plan.cwd, ".agents");
      if (
        !(await lstat(agents).catch(() => undefined)) &&
        !createdDirs.includes(agents)
      )
        createdDirs.push(agents);
      options.signal?.throwIfAborted();
      const restore = async () => {
        for (const path of changed.reverse()) {
          await rm(path, { recursive: true, force: true });
          const backup = backups.get(path);
          if (backup)
            await cp(backup, path, { recursive: true, dereference: false });
        }
        if (lockBytes) await writeFile(lockPath, lockBytes);
        else await rm(lockPath, { force: true });
        for (const dir of createdDirs.sort((a, b) => b.length - a.length)) {
          await rmdir(dir).catch((error: unknown) => {
            if (!isMissing(error)) throw error;
          });
        }
      };
      const cancelIfNeeded = async () => {
        if (!options.signal?.aborted) return;
        try {
          await restore();
        } catch (cause) {
          throw new RuntimeError("Cancellation restore failed", { cause });
        }
        throw new CancelError();
      };
      const updates: Record<string, LockedPack> = {};
      let failure: unknown;
      try {
        for (const action of actions) {
          options.signal?.throwIfAborted();
          if (action.action === "skip") continue;
          const destination = await safePath(
            plan.cwd,
            `${action.target}/${action.skill.name}`,
          );
          changed.push(destination);
          await mkdir(dirname(destination), { recursive: true });
          if (action.action === "overwrite")
            await rm(destination, { recursive: true, force: true });
          if (options.copy) await options.copy(action.source, destination);
          else
            await cp(action.source, destination, {
              recursive: true,
              dereference: false,
            });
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
        failure = cause;
      }
      await cancelIfNeeded();
      const lockfile = Object.keys(updates).length
        ? mergeLockfile(old, updates, registry, version)
        : old;
      if (lockfile && Object.keys(updates).length) {
        try {
          await writeLockfile(plan.cwd, lockfile);
        } catch (cause) {
          throw new RuntimeError("Cannot write lockfile", {
            cause: failure ? new AggregateError([failure, cause]) : cause,
          });
        }
      }
      await cancelIfNeeded();
      if (failure)
        throw new RuntimeError("Installation copy failed", { cause: failure });
      return { actions, lockfile };
    },
    options,
  );
}
