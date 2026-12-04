import { resolve } from "node:path";
import { parseArgs as nodeParseArgs } from "node:util";
import { UsageError } from "./errors.js";
import { detectLocale, t } from "./i18n.js";
import type { Lang, Registry } from "./types.js";

export interface CliOptions {
  command: "install" | "list";
  lang?: Lang;
  target?: "agents" | "claude" | "both";
  packs?: string[];
  superpowers?: string | string[];
  yes: boolean;
  force: boolean;
  dryRun: boolean;
  cwd: string;
  help: boolean;
  version: boolean;
  json: boolean;
}

export function argumentLang(args: string[], fallback: Lang): Lang {
  let lang = fallback;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    if (arg === "--") break;
    const value =
      arg === "--lang"
        ? args[++index]
        : arg.startsWith("--lang=")
          ? arg.slice(7)
          : undefined;
    if (value === "en" || value === "id") lang = value;
  }
  return lang;
}

export function parseArgs(
  args: string[],
  registry: Registry,
  defaultLang: Lang = detectLocale(),
  cwd = process.cwd(),
): CliOptions {
  defaultLang = argumentLang(args, defaultLang);
  let parsed;
  try {
    parsed = nodeParseArgs({
      args,
      allowPositionals: true,
      strict: true,
      options: {
        lang: { type: "string" },
        target: { type: "string" },
        packs: { type: "string" },
        superpowers: { type: "string" },
        yes: { type: "boolean", short: "y" },
        force: { type: "boolean" },
        "dry-run": { type: "boolean" },
        cwd: { type: "string" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
        json: { type: "boolean" },
      },
    });
  } catch (cause) {
    throw new UsageError(t(defaultLang, "error.invalidArgs"), { cause });
  }
  const { values, positionals } = parsed;
  const lang =
    values.lang === "en" || values.lang === "id" ? values.lang : defaultLang;
  const invalid = (option: string, value: string): never => {
    throw new UsageError(t(lang, "error.invalidOption", { option, value }));
  };
  if (values.lang !== undefined && values.lang !== "en" && values.lang !== "id")
    invalid("--lang", values.lang);
  if (
    values.target !== undefined &&
    values.target !== "agents" &&
    values.target !== "claude" &&
    values.target !== "both"
  )
    invalid("--target", values.target);
  if (values.cwd === "") invalid("--cwd", values.cwd);

  const command = positionals[0] ?? "install";
  if (command !== "install" && command !== "list")
    throw new UsageError(t(lang, "error.invalidCommand", { command }));
  if (positionals.length > 1)
    throw new UsageError(t(lang, "error.invalidArgs"));

  const yes = values.yes ?? false;
  const result: CliOptions = {
    command,
    yes,
    force: values.force ?? false,
    dryRun: values["dry-run"] ?? false,
    cwd: resolve(cwd, values.cwd ?? "."),
    help: values.help ?? false,
    version: values.version ?? false,
    json: values.json ?? false,
  };
  if (values.lang !== undefined || yes) result.lang = lang;
  if (
    values.target === "agents" ||
    values.target === "claude" ||
    values.target === "both"
  )
    result.target = values.target;
  else if (yes) result.target = "agents";

  if (values.packs !== undefined) {
    const ids =
      values.packs === "all"
        ? registry.packs.map((pack) => pack.id)
        : values.packs.split(",");
    for (const id of ids) {
      if (!registry.packs.some((pack) => pack.id === id))
        throw new UsageError(
          t(lang, "error.unknownPack", {
            id,
            list: registry.packs.map((pack) => pack.id).join(", "),
          }),
        );
    }
    result.packs = [...new Set(ids)];
  } else if (yes && command === "install" && !result.help && !result.version) {
    throw new UsageError(t(lang, "error.packsRequired"));
  }

  if (values.superpowers !== undefined) {
    const pack = registry.packs.find((pack) => pack.id === "superpowers");
    if (pack?.presets?.some((preset) => preset.id === values.superpowers)) {
      result.superpowers = values.superpowers;
    } else {
      const skills = values.superpowers.split(",");
      for (const id of skills) {
        if (!pack?.skills.some((skill) => skill.name === id))
          throw new UsageError(t(lang, "error.unknownSkill", { id }));
      }
      result.superpowers = [...new Set(skills)];
    }
  } else if (yes) result.superpowers = "full";
  return result;
}
