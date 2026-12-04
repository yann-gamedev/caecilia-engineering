import {
  cp,
  copyFile,
  lstat,
  mkdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import { constants } from "node:fs";
import { basename, join } from "node:path";
import { RuntimeError } from "../errors.js";
import type { InstallPlan, Pack, SkillEntry } from "../types.js";
import type { Downloads } from "./download.js";
import { isMissing, relativePath } from "./paths.js";

export interface AssembledSkill {
  pack: Pack;
  skill: SkillEntry;
  source: string;
}

export async function assemble(
  plan: InstallPlan,
  downloads: Downloads,
): Promise<AssembledSkill[]> {
  const out = join(downloads.root, "out");
  await mkdir(out);
  const result: AssembledSkill[] = [];
  const names = new Set<string>();
  for (const { pack, skills } of plan.items) {
    const repo = downloads.repos.get(pack);
    if (!repo) throw new RuntimeError("Missing staged repository");
    for (const skill of skills) {
      const name = relativePath(skill.name);
      if (name.includes("/") || names.has(name.toLowerCase()))
        throw new RuntimeError(`Invalid destination skill: ${name}`);
      names.add(name.toLowerCase());
      const source = join(out, name);
      await cp(join(repo, relativePath(skill.path)), source, {
        recursive: true,
        dereference: false,
        filter: async (path) => {
          const stat = await lstat(path);
          if (stat.isSymbolicLink() || (!stat.isFile() && !stat.isDirectory()))
            throw new RuntimeError(`Unsafe staged file: ${path}`);
          return true;
        },
      });
      for (const path of pack.license.files) {
        try {
          await copyFile(
            join(repo, relativePath(path)),
            join(source, basename(relativePath(path))),
            constants.COPYFILE_EXCL,
          );
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        }
      }
      if (pack.license.attribution !== undefined) {
        const path = join(source, "ATTRIBUTION.md");
        try {
          // Existing upstream attribution cannot be overwritten, even by metadata.
          const existing = await readFile(path, "utf8");
          if (existing !== pack.license.attribution)
            throw new RuntimeError(`Attribution collision: ${skill.name}`);
        } catch (error) {
          if (!isMissing(error)) throw error;
          await writeFile(path, pack.license.attribution, { flag: "wx" });
        }
      }
      result.push({ pack, skill, source });
    }
  }
  return result;
}
