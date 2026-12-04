import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { argumentLang, parseArgs } from "../src/args.js";
import { loadRegistry } from "../src/core/registry.js";
import { UsageError } from "../src/errors.js";
import type { Registry } from "../src/types.js";

let registry: Registry;
beforeAll(async () => {
  registry = await loadRegistry();
});
const parse = (args: string[]) => parseArgs(args, registry, "en");

describe("CLI arguments", () => {
  it("leaves missing interactive choices unset", () => {
    expect(parse([])).toEqual({
      command: "install",
      yes: false,
      force: false,
      dryRun: false,
      cwd: process.cwd(),
      help: false,
      version: false,
      json: false,
    });
    expect(parse(["install"])).toEqual(parse([]));
  });

  it("accepts all install flags and resolves cwd without writing", () => {
    expect(
      parse([
        "install",
        "--lang",
        "id",
        "--target",
        "both",
        "--packs",
        "caveman,grill-me",
        "--superpowers",
        "writing-skills,test-driven-development",
        "--yes",
        "--force",
        "--dry-run",
        "--cwd",
        "example",
      ]),
    ).toEqual({
      command: "install",
      lang: "id",
      target: "both",
      packs: ["caveman", "grill-me"],
      superpowers: ["writing-skills", "test-driven-development"],
      yes: true,
      force: true,
      dryRun: true,
      cwd: resolve("example"),
      help: false,
      version: false,
      json: false,
    });
  });

  it("expands --packs all in registry order", () => {
    expect(parse(["--packs=all"]).packs).toEqual(
      registry.packs.map((pack) => pack.id),
    );
  });

  it("applies --yes defaults without selecting packs implicitly", () => {
    expect(parse(["-y", "--packs", "caveman"])).toMatchObject({
      lang: "en",
      target: "agents",
      superpowers: "full",
      packs: ["caveman"],
      yes: true,
    });
    expect(parseArgs(["--yes", "--packs", "all"], registry, "id").lang).toBe(
      "id",
    );
    expect(() => parse(["--yes"])).toThrow("--packs is required with --yes.");
  });

  it("retains explicit choices with --yes", () => {
    expect(
      parse([
        "--yes",
        "--packs",
        "superpowers",
        "--lang",
        "id",
        "--target",
        "claude",
        "--superpowers",
        "core",
      ]),
    ).toMatchObject({
      lang: "id",
      target: "claude",
      superpowers: "core",
    });
  });

  it.each(["full", "core", "quality"])("accepts preset %s", (preset) => {
    expect(parse(["--superpowers", preset]).superpowers).toBe(preset);
  });

  it("accepts one explicit skill and defers closure to resolver", () => {
    expect(parse(["--superpowers", "writing-skills"]).superpowers).toEqual([
      "writing-skills",
    ]);
  });

  it("deduplicates pack and skill selections", () => {
    const result = parse([
      "--packs",
      "caveman,caveman",
      "--superpowers",
      "writing-skills,writing-skills",
    ]);
    expect(result.packs).toEqual(["caveman"]);
    expect(result.superpowers).toEqual(["writing-skills"]);
  });

  it("accepts list flags without requiring --yes", () => {
    expect(
      parse(["list", "--lang", "id", "--json", "--cwd", "project"]),
    ).toMatchObject({
      command: "list",
      lang: "id",
      json: true,
      cwd: resolve("project"),
    });
    expect(parse(["list"]).command).toBe("list");
  });

  it.each(["-h", "--help", "-v", "--version"])(
    "accepts %s without packs",
    (flag) => {
      const result = parse([flag, "--yes"]);
      expect(
        flag === "-h" || flag === "--help" ? result.help : result.version,
      ).toBe(true);
    },
  );

  it.each([
    ["--yes"],
    ["--unknown"],
    ["--lang"],
    ["--target"],
    ["--packs"],
    ["--superpowers"],
    ["--cwd"],
    ["--yes=false"],
    ["--lang", "fr"],
    ["--target", "global"],
    ["--packs", "missing"],
    ["--packs", ""],
    ["--packs", "caveman,"],
    ["--packs", "all,caveman"],
    ["--superpowers", "missing"],
    ["--superpowers", ""],
    ["--superpowers", "writing-skills,"],
    ["--superpowers", "core,quality"],
    ["--cwd", ""],
    ["update"],
    ["install", "extra"],
  ])("maps invalid args %j to UsageError exit 2", (...args) => {
    try {
      parse(args);
      expect.fail("Expected UsageError");
    } catch (error) {
      expect(error).toBeInstanceOf(UsageError);
      expect((error as UsageError).exitCode).toBe(2);
    }
  });

  it("uses selected language for validation messages", () => {
    expect(() => parse(["--lang", "id", "--yes"])).toThrow(
      "Kalau memakai --yes, tentukan --packs juga.",
    );
    expect(() => parse(["--lang", "id", "--superpowers", "missing"])).toThrow(
      "Skill atau preset Superpowers tidak dikenal: missing",
    );
  });

  it.each([
    ["--lang", "id", "--unknown"],
    ["--lang=id", "--target"],
    ["--unknown", "--lang=id"],
  ])(
    "pre-scans explicit language before native parser rejects %j",
    (...args) => {
      expect(() => parse(args)).toThrow("Argumen tidak valid");
    },
  );

  it("language pre-scan honors -- and last valid value", () => {
    expect(argumentLang(["--lang=id", "--lang", "en"], "id")).toBe("en");
    expect(argumentLang(["--", "--lang=id"], "en")).toBe("en");
    expect(argumentLang(["--lang=invalid"], "id")).toBe("id");
  });

  it("preserves native parseArgs failure as cause", () => {
    expect(() => parse(["--unknown"])).toThrow(
      expect.objectContaining({
        cause: expect.any(Error),
        exitCode: 2,
      }),
    );
  });

  it("resolves --cwd against injected base directory", () => {
    expect(
      parseArgs(["--cwd", "nested"], registry, "en", resolve("base")).cwd,
    ).toBe(resolve("base", "nested"));
  });
});
