import { readFileSync } from "node:fs";
import { Ajv } from "ajv";
import { describe, expect, it } from "vitest";
import { assertValid, getPack, loadRegistry } from "../src/core/registry.js";
import { CancelError, RuntimeError, UsageError } from "../src/errors.js";
import type { Registry } from "../src/types.js";

const raw: unknown = JSON.parse(
  readFileSync(new URL("../registry.json", import.meta.url), "utf8"),
);
assertValid(raw);
const registry = raw;
const schema: object = JSON.parse(
  readFileSync(
    new URL("../schema/registry.schema.json", import.meta.url),
    "utf8",
  ),
) as object;
const validate = new Ajv({ strict: true }).compile(schema);

function changed(mutate: (registry: Registry) => void): Registry {
  const copy = structuredClone(registry);
  mutate(copy);
  return copy;
}

const mutations: [string, (registry: Registry) => void][] = [
  ["duplicate pack ids", (r) => r.packs.push(structuredClone(r.packs[0]!))],
  [
    "duplicate skill names across packs",
    (r) => {
      r.packs[1]!.skills[0]!.name = r.packs[0]!.skills[0]!.name;
    },
  ],
  [
    "duplicate skill names within a pack",
    (r) => {
      r.packs[0]!.skills.push(structuredClone(r.packs[0]!.skills[0]!));
    },
  ],
  [
    "short ref",
    (r) => {
      r.packs[0]!.ref = "abc123";
    },
  ],
  [
    "uppercase ref",
    (r) => {
      r.packs[0]!.ref = "A".repeat(40);
    },
  ],
  [
    "unknown requires",
    (r) => {
      r.packs[0]!.skills[0]!.requires = ["missing"];
    },
  ],
  [
    "cross-pack requires",
    (r) => {
      r.packs[0]!.skills[0]!.requires = ["caveman"];
    },
  ],
  [
    "unknown recommends",
    (r) => {
      r.packs[0]!.skills[0]!.recommends = ["missing"];
    },
  ],
  [
    "unknown preset skill",
    (r) => {
      r.packs[0]!.presets![0]!.skills = ["missing"];
    },
  ],
  [
    "missing description language",
    (r) => {
      Reflect.deleteProperty(r.packs[0]!.description, "id");
    },
  ],
  [
    "missing preset language",
    (r) => {
      Reflect.deleteProperty(r.packs[0]!.presets![0]!.label, "en");
    },
  ],
  [
    "missing notes language",
    (r) => {
      Reflect.deleteProperty(r.packs[0]!.notes!, "id");
    },
  ],
  [
    "unequal notes lengths",
    (r) => {
      r.packs[0]!.notes!.en.push("extra");
    },
  ],
];

describe("registry", () => {
  it("validates the shipped registry with assertValid and JSON Schema", async () => {
    expect(validate(registry), JSON.stringify(validate.errors)).toBe(true);
    expect(await loadRegistry()).toEqual(registry);
    expect(registry.packs).toHaveLength(8);
    expect(getPack(registry, "superpowers").skills).toHaveLength(15);
  });

  it.each(mutations)("rejects %s", (_, mutate) => {
    expect(() => assertValid(changed(mutate))).toThrow(RuntimeError);
  });

  it.each([null, [], {}, { ...registry, registryVersion: 2 }])(
    "rejects malformed root %j",
    (value) => {
      expect(() => assertValid(value)).toThrow(RuntimeError);
      expect(validate(value)).toBe(false);
    },
  );

  it("schema rejects malformed structural fields", () => {
    for (const value of [
      changed((r) => {
        r.packs[0]!.ref = "main";
      }),
      changed((r) => {
        Reflect.deleteProperty(r.packs[0]!.description, "id");
      }),
      changed((r) => {
        Reflect.deleteProperty(r.packs[0]!.presets![0]!.label, "en");
      }),
      changed((r) => {
        Reflect.deleteProperty(r.packs[0]!.notes!, "id");
      }),
    ])
      expect(validate(value)).toBe(false);
  });

  it("allows requires cycles", () => {
    const cyclic = changed((r) => {
      r.packs[0]!.skills[0]!.requires = ["brainstorming"];
      r.packs[0]!.skills[1]!.requires = ["using-superpowers"];
    });
    expect(() => assertValid(cyclic)).not.toThrow();
    expect(validate(cyclic)).toBe(true);
  });

  it("classifies missing registry and unknown pack errors", async () => {
    await expect(
      loadRegistry(new URL("./missing.json", import.meta.url)),
    ).rejects.toBeInstanceOf(RuntimeError);
    expect(() => getPack(registry, "missing")).toThrow(UsageError);
    expect(new RuntimeError().exitCode).toBe(1);
    expect(new UsageError().exitCode).toBe(2);
    expect(new CancelError().exitCode).toBe(130);
  });
});
