import { beforeAll, describe, expect, it } from "vitest";
import { getPack, loadRegistry } from "../src/core/registry.js";
import { resolvePack } from "../src/core/resolve.js";
import { UsageError } from "../src/errors.js";
import type { Pack, PlanItem, Registry } from "../src/types.js";

let registry: Registry;
let superpowers: Pack;
const names = (item: PlanItem) => item.skills.map((skill) => skill.name);

beforeAll(async () => {
  registry = await loadRegistry();
  superpowers = getPack(registry, "superpowers");
});

describe("SPEC §4.1 expected closures", () => {
  it("core: exactly the nine skills specified, in registry order", () => {
    const result = resolvePack(superpowers, "core");
    expect(names(result)).toEqual([
      "using-superpowers",
      "brainstorming",
      "writing-plans",
      "executing-plans",
      "subagent-driven-development",
      "using-git-worktrees",
      "finishing-a-development-branch",
      "test-driven-development",
      "verification-before-completion",
    ]);
    expect(result.autoAdded).toEqual([
      "subagent-driven-development",
      "using-git-worktrees",
      "finishing-a-development-branch",
      "test-driven-development",
      "verification-before-completion",
    ]);
    expect(result.presetId).toBe("core");
  });

  it("quality: exactly five skills, autoAdded = []", () => {
    const result = resolvePack(superpowers, "quality");
    expect(names(result)).toEqual([
      "test-driven-development",
      "systematic-debugging",
      "verification-before-completion",
      "requesting-code-review",
      "receiving-code-review",
    ]);
    expect(result.autoAdded).toEqual([]);
  });

  it('["writing-skills"]: writing-skills + test-driven-development', () => {
    const result = resolvePack(superpowers, ["writing-skills"]);
    // SPEC sorts final closure by registry order, not selection order.
    expect(names(result)).toEqual([
      "test-driven-development",
      "writing-skills",
    ]);
    expect(result.autoAdded).toEqual(["test-driven-development"]);
    expect(result.presetId).toBeUndefined();
  });
});

describe("resolution boundaries", () => {
  it("full defaults to all 15 skills without additions", () => {
    const result = resolvePack(superpowers);
    expect(result.skills).toEqual(superpowers.skills);
    expect(result.skills).toHaveLength(15);
    expect(result.autoAdded).toEqual([]);
    expect(result.presetId).toBe("full");
  });

  it.each(["unknown", ["unknown"], ["caveman"]])(
    "rejects unknown preset/skill %j",
    (selection) => {
      expect(() => resolvePack(superpowers, selection)).toThrow(UsageError);
    },
  );

  it("terminates cycles, deduplicates choices, and retains registry order", () => {
    const cyclic = structuredClone(superpowers);
    cyclic.skills[0]!.requires = ["brainstorming"];
    cyclic.skills[1]!.requires = ["using-superpowers"];
    const result = resolvePack(cyclic, ["brainstorming", "brainstorming"]);
    expect(names(result)).toEqual(["using-superpowers", "brainstorming"]);
    expect(result.autoAdded).toEqual(["using-superpowers"]);
  });

  it("does not expand recommends", () => {
    const result = resolvePack(superpowers, ["using-superpowers"]);
    expect(names(result)).toEqual(["using-superpowers"]);
    expect(result.autoAdded).toEqual([]);
  });

  it("installs every skill of each non-selectable pack", () => {
    for (const pack of registry.packs.filter((pack) => !pack.selectable)) {
      const result = resolvePack(pack);
      expect(result.skills).toEqual(pack.skills);
      expect(result.autoAdded).toEqual([]);
      expect(result.presetId).toBeUndefined();
    }
  });

  it("does not mutate input", () => {
    const before = structuredClone(superpowers);
    const selection = ["writing-plans"];
    resolvePack(superpowers, selection);
    expect(superpowers).toEqual(before);
    expect(selection).toEqual(["writing-plans"]);
  });
});
