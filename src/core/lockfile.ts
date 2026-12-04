import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname } from "node:path";
import { CoreError, rawReason } from "../errors.js";
import type { LockedPack, Lockfile, Registry } from "../types.js";
import { isMissing, safePath } from "./paths.js";

const path = ".agents/caecilia-engineering.lock.json";

export async function readLockfile(cwd: string): Promise<Lockfile | undefined> {
  try {
    const value: unknown = JSON.parse(
      await readFile(await safePath(cwd, path), "utf8"),
    );
    const lock = value as Lockfile;
    if (
      !lock ||
      lock.lockfileVersion !== 1 ||
      lock.tool?.name !== "caecilia-engineering" ||
      typeof lock.tool.version !== "string" ||
      !lock.packs ||
      typeof lock.packs !== "object" ||
      Array.isArray(lock.packs)
    )
      throw new CoreError("INVALID_LOCKFILE");
    for (const entry of Object.values(lock.packs)) {
      if (
        !entry ||
        typeof entry.repo !== "string" ||
        typeof entry.ref !== "string" ||
        typeof entry.license !== "string" ||
        typeof entry.installedAt !== "string" ||
        !Array.isArray(entry.skills) ||
        !entry.skills.every((name) => typeof name === "string") ||
        !Array.isArray(entry.targets) ||
        !entry.targets.every(
          (target) =>
            target === ".agents/skills" || target === ".claude/skills",
        ) ||
        (entry.preset !== undefined && typeof entry.preset !== "string")
      )
        throw new CoreError("INVALID_LOCKFILE");
    }
    return lock;
  } catch (cause) {
    if (isMissing(cause)) return undefined;
    if (cause instanceof CoreError) throw cause;
    throw new CoreError(
      "LOCKFILE_READ",
      { path, reason: rawReason(cause) },
      { cause },
    );
  }
}

export function mergeLockfile(
  old: Lockfile | undefined,
  updates: Record<string, LockedPack>,
  registry: Registry,
  version: string,
): Lockfile {
  const packs = new Map(Object.entries(old?.packs ?? {}));
  for (const [id, entry] of Object.entries(updates)) {
    const previous = packs.get(id);
    packs.set(id, {
      ...entry,
      targets: [...new Set([...(previous?.targets ?? []), ...entry.targets])],
      skills: [...new Set([...(previous?.skills ?? []), ...entry.skills])],
    });
  }
  const order = [...registry.packs.map((pack) => pack.id), ...packs.keys()];
  return {
    lockfileVersion: 1,
    tool: { name: "caecilia-engineering", version },
    packs: Object.fromEntries(
      [...new Set(order)]
        .filter((id) => packs.has(id))
        .map((id) => [id, packs.get(id)!]),
    ),
  };
}

export async function writeLockfile(
  cwd: string,
  lock: Lockfile,
): Promise<void> {
  try {
    const destination = await safePath(cwd, path);
    await mkdir(dirname(destination), { recursive: true });
    const temp = await safePath(cwd, `.agents/.caecilia-${randomUUID()}.tmp`);
    try {
      await writeFile(temp, `${JSON.stringify(lock, null, 2)}\n`, {
        flag: "wx",
      });
      await safePath(cwd, path);
      await rename(temp, destination);
    } finally {
      await rm(temp, { force: true });
    }
  } catch (cause) {
    if (cause instanceof CoreError) throw cause;
    throw new CoreError(
      "LOCKFILE_WRITE",
      { path, reason: rawReason(cause) },
      { cause },
    );
  }
}
