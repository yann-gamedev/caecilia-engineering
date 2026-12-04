import type { CliOptions } from "../args.js";
import { readLockfile } from "../core/lockfile.js";
import { detectLocale } from "../i18n.js";
import type { Registry } from "../types.js";
import { list } from "../ui/format.js";

export async function listCommand(
  options: CliOptions,
  registry: Registry,
): Promise<string> {
  const lock = await readLockfile(options.cwd);
  if (!options.json)
    return list(registry, lock, options.lang ?? detectLocale());
  return JSON.stringify(
    {
      packs: registry.packs.map((pack) => ({
        id: pack.id,
        name: pack.name,
        repo: pack.repo,
        ref: pack.ref,
        skillCount: pack.skills.length,
        installed: lock?.packs[pack.id]
          ? {
              ref: lock.packs[pack.id]!.ref,
              targets: lock.packs[pack.id]!.targets,
              skills: lock.packs[pack.id]!.skills,
            }
          : null,
      })),
    },
    null,
    2,
  );
}
