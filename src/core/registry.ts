import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { CoreError, CoreUsageError, rawReason } from "../errors.js";
import type { Pack, Registry } from "../types.js";

type ObjectValue = Record<string, unknown>;

function check(condition: unknown, field: string): asserts condition {
  if (!condition) throw new CoreError("INVALID_REGISTRY", { path: field });
}

function object(value: unknown, field: string): ObjectValue {
  check(
    value !== null && typeof value === "object" && !Array.isArray(value),
    field,
  );
  return value as ObjectValue;
}

function string(value: unknown, field: string): asserts value is string {
  check(typeof value === "string", field);
}

function array(value: unknown, field: string): asserts value is unknown[] {
  check(Array.isArray(value), field);
}

function strings(value: unknown, field: string): asserts value is string[] {
  array(value, field);
  for (const entry of value) string(entry, field);
}

function localized(value: unknown, field: string): void {
  const entry = object(value, field);
  string(entry.en, `${field}.en`);
  string(entry.id, `${field}.id`);
}

export function assertValid(value: unknown): asserts value is Registry {
  const registry = object(value, "root");
  check(registry.registryVersion === 1, "registryVersion");
  string(registry.updatedAt, "updatedAt");
  check(/^\d{4}-\d{2}-\d{2}$/.test(registry.updatedAt), "updatedAt");
  array(registry.packs, "packs");
  const packIds = new Set<string>();
  const allSkills = new Set<string>();

  for (const entry of registry.packs) {
    const pack = object(entry, "pack");
    for (const field of ["id", "name", "repo", "ref"])
      string(pack[field], `pack.${field}`);
    const id = pack.id as string;
    check(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id), "pack.id");
    check(!packIds.has(id), `duplicate pack ${id}`);
    packIds.add(id);
    check(/^[^/]+\/[^/]+$/.test(pack.repo as string), `${id}.repo`);
    check(/^[0-9a-f]{40}$/.test(pack.ref as string), `${id}.ref`);
    check(typeof pack.selectable === "boolean", `${id}.selectable`);
    localized(pack.description, `${id}.description`);
    const license = object(pack.license, `${id}.license`);
    string(license.spdx, `${id}.license.spdx`);
    strings(license.files, `${id}.license.files`);
    if (license.attribution !== undefined)
      string(license.attribution, `${id}.license.attribution`);
    if (pack.notes !== undefined) {
      const notes = object(pack.notes, `${id}.notes`);
      strings(notes.en, `${id}.notes.en`);
      strings(notes.id, `${id}.notes.id`);
      check(notes.en.length === notes.id.length, `${id}.notes lengths`);
    }
    array(pack.skills, `${id}.skills`);
    const names = new Set<string>();
    for (const entry of pack.skills) {
      const skill = object(entry, `${id}.skill`);
      string(skill.name, `${id}.skill.name`);
      string(skill.path, `${id}.${skill.name}.path`);
      check(!allSkills.has(skill.name), `duplicate skill ${skill.name}`);
      allSkills.add(skill.name);
      names.add(skill.name);
    }
    for (const entry of pack.skills) {
      const skill = object(entry, `${id}.skill`);
      for (const field of ["requires", "recommends"]) {
        if (skill[field] === undefined) continue;
        strings(skill[field], `${id}.${String(skill.name)}.${field}`);
        for (const name of skill[field])
          check(
            names.has(name),
            `${id}.${String(skill.name)}.${field}: ${name}`,
          );
      }
    }
    if (pack.presets !== undefined) {
      array(pack.presets, `${id}.presets`);
      for (const entry of pack.presets) {
        const preset = object(entry, `${id}.preset`);
        check(
          ["full", "core", "quality"].includes(preset.id as string),
          `${id}.preset.id`,
        );
        localized(preset.label, `${id}.preset.label`);
        if (preset.skills === "*") continue;
        strings(preset.skills, `${id}.preset.skills`);
        for (const name of preset.skills)
          check(names.has(name), `${id}.preset.skills: ${name}`);
      }
    }
  }
}

export async function loadRegistry(
  path: string | URL = existsSync(new URL("../registry.json", import.meta.url))
    ? new URL("../registry.json", import.meta.url)
    : new URL("../../registry.json", import.meta.url),
): Promise<Registry> {
  try {
    const value: unknown = JSON.parse(await readFile(path, "utf8"));
    assertValid(value);
    return value;
  } catch (cause) {
    if (cause instanceof CoreError) throw cause;
    throw new CoreError(
      "REGISTRY_READ",
      { reason: rawReason(cause) },
      { cause },
    );
  }
}

export function getPack(registry: Registry, id: string): Pack {
  const pack = registry.packs.find((pack) => pack.id === id);
  if (!pack)
    throw new CoreUsageError("UNKNOWN_PACK", {
      id,
      list: registry.packs.map((pack) => pack.id).join(", "),
    });
  return pack;
}
