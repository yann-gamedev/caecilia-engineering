import { readFileSync } from "node:fs";
import { RuntimeError } from "./errors.js";
import type { Lang } from "./types.js";

const locales = {
  en: JSON.parse(
    readFileSync(new URL("../locales/en.json", import.meta.url), "utf8"),
  ) as Record<string, string>,
  id: JSON.parse(
    readFileSync(new URL("../locales/id.json", import.meta.url), "utf8"),
  ) as Record<string, string>,
};

export function detectLocale(
  locale = Intl.DateTimeFormat().resolvedOptions().locale,
  langEnv = process.env.LANG ?? "",
): Lang {
  return [locale, langEnv].some((value) => value.toLowerCase().startsWith("id"))
    ? "id"
    : "en";
}

export function t(
  lang: Lang,
  key: string,
  vars: Record<string, string | number> = {},
): string {
  const text = locales[lang][key];
  if (text === undefined)
    throw new RuntimeError(`Unknown translation key: ${key}`);
  return text.replace(/\{(\w+)\}/g, (_, name: string) => {
    if (!Object.hasOwn(vars, name))
      throw new RuntimeError(`Missing translation variable: ${key}.${name}`);
    return String(vars[name]);
  });
}
