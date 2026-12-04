import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadRegistry } from "../src/core/registry.js";
import { RuntimeError } from "../src/errors.js";
import { detectLocale, t } from "../src/i18n.js";

const en = JSON.parse(
  readFileSync(new URL("../locales/en.json", import.meta.url), "utf8"),
) as Record<string, string>;
const id = JSON.parse(
  readFileSync(new URL("../locales/id.json", import.meta.url), "utf8"),
) as Record<string, string>;
const vars = (text: string) =>
  [
    ...new Set([...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1])),
  ].sort();

describe("i18n", () => {
  it("has identical key sets and matching interpolation variables", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(id).sort());
    for (const [key, text] of Object.entries(en)) {
      expect(text.trim(), key).not.toBe("");
      expect(id[key]!.trim(), key).not.toBe("");
      expect(vars(text), key).toEqual(vars(id[key]!));
    }
  });

  it("matches every key and exact copy in DESIGN §4", () => {
    const design = readFileSync(
      new URL("../docs/DESIGN.md", import.meta.url),
      "utf8",
    ).split("## 4. String table")[1]!;
    const rows = [...design.matchAll(/^\| `([^`]+)` \| (.*?) \| (.*?) \|$/gm)];
    const decode = (text: string) =>
      text.replaceAll("\\|", "|").replaceAll("\\n", "\n");
    expect(rows).toHaveLength(Object.keys(en).length);
    for (const [, key, english, indonesian] of rows) {
      expect(en[key!], key).toBe(decode(english!));
      expect(id[key!], key).toBe(decode(indonesian!));
    }
  });

  it("has exactly one hint per Superpowers skill", async () => {
    const registry = await loadRegistry();
    const hints = Object.keys(en).filter((key) => key.startsWith("sp.skill."));
    expect(hints.sort()).toEqual(
      registry.packs[0]!.skills.map((skill) => `sp.skill.${skill.name}`).sort(),
    );
    expect(hints).toHaveLength(15);
  });

  it("interpolates every supplied variable without treating values as templates", () => {
    expect(t("en", "summary.total", { skills: 9, packs: 1 })).toBe(
      "Total: 9 skills from 1 packs",
    );
    expect(t("id", "summary.total", { skills: 9, packs: 1 })).toBe(
      "Total: 9 skill dari 1 pack",
    );
    expect(t("en", "download.done", { repo: "{ref}$&" })).toBe("{ref}$&");
    expect(t("id", "cancel")).toBe(id.cancel);
  });

  it("rejects missing keys and variables", () => {
    expect(() => t("en", "missing")).toThrow(RuntimeError);
    expect(() => t("id", "summary.total", { skills: 1 })).toThrow(RuntimeError);
    expect(() =>
      t("en", "download.done", Object.create({ repo: "x" })),
    ).toThrow(RuntimeError);
  });

  it.each([
    ["id-ID", "", "id"],
    ["en-US", "id_ID.UTF-8", "id"],
    ["ID", "en_US", "id"],
    ["en-US", "en_US.UTF-8", "en"],
    ["", "", "en"],
  ] as const)("detects %s / %s as %s", (locale, env, expected) => {
    expect(detectLocale(locale, env)).toBe(expected);
  });
});
