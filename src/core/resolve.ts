import { UsageError } from "../errors.js";
import type { Pack, PlanItem } from "../types.js";

export function resolvePack(
  pack: Pack,
  selection: string | string[] = "full",
): PlanItem {
  if (!pack.selectable) {
    return { pack, skills: [...pack.skills], autoAdded: [] };
  }

  const preset =
    typeof selection === "string"
      ? pack.presets?.find((preset) => preset.id === selection)
      : undefined;
  if (typeof selection === "string" && !preset) {
    throw new UsageError(`Unknown Superpowers skill or preset: ${selection}`);
  }
  const chosen = new Set(
    preset
      ? preset.skills === "*"
        ? pack.skills.map((skill) => skill.name)
        : preset.skills
      : (selection as string[]),
  );
  const byName = new Map(pack.skills.map((skill) => [skill.name, skill]));
  const queue = [...chosen];
  const visited = new Set<string>();
  for (let index = 0; index < queue.length; index++) {
    const name = queue[index]!;
    if (visited.has(name)) continue;
    const skill = byName.get(name);
    if (!skill) {
      throw new UsageError(`Unknown Superpowers skill or preset: ${name}`);
    }
    visited.add(name);
    queue.push(...(skill.requires ?? []));
  }
  const skills = pack.skills.filter((skill) => visited.has(skill.name));
  return {
    pack,
    skills,
    autoAdded: skills
      .filter((skill) => !chosen.has(skill.name))
      .map((skill) => skill.name),
    ...(preset ? { presetId: preset.id } : {}),
  };
}
