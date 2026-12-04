import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  mergeLockfile,
  readLockfile,
  writeLockfile,
} from "../src/core/lockfile.js";
import type { LockedPack, Lockfile, Registry } from "../src/types.js";

const entry: LockedPack = {
  repo: "a/b",
  ref: "a".repeat(40),
  license: "MIT",
  installedAt: "2026-12-04T00:00:00.000Z",
  targets: [".agents/skills"],
  skills: ["one"],
  preset: "full",
};
const registry = {
  registryVersion: 1,
  updatedAt: "2026-12-04",
  packs: [{ id: "first" }, { id: "second" }],
} as Registry;
const old: Lockfile = {
  lockfileVersion: 1,
  tool: { name: "caecilia-engineering", version: "old" },
  packs: { second: entry, first: entry, historical: entry },
};

describe("lockfile", () => {
  it("replaces metadata, unions targets/skills, preserves untouched packs and registry order", () => {
    const before = structuredClone(old);
    const next = {
      ...entry,
      ref: "b".repeat(40),
      targets: [".claude/skills"] as const,
      skills: ["two", "one"],
      installedAt: "new",
    };
    const result = mergeLockfile(
      old,
      { first: { ...next, targets: [...next.targets], preset: "core" } },
      registry,
      "1",
    );
    expect(Object.keys(result.packs)).toEqual([
      "first",
      "second",
      "historical",
    ]);
    expect(result.packs.first).toEqual({
      ...next,
      targets: [".agents/skills", ".claude/skills"],
      skills: ["one", "two"],
      preset: "core",
    });
    expect(result.packs.second).toEqual(entry);
    expect(old).toEqual(before);
  });

  it("creates a fresh lockfile without duplicate values", () => {
    expect(mergeLockfile(undefined, { first: entry }, registry, "1")).toEqual({
      lockfileVersion: 1,
      tool: { name: "caecilia-engineering", version: "1" },
      packs: { first: entry },
    });
  });

  it("round-trips with two-space indentation and trailing newline; rejects corrupt files", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "caecilia-lock-test-"));
    try {
      expect(await readLockfile(cwd)).toBeUndefined();
      await writeLockfile(cwd, old);
      expect(await readLockfile(cwd)).toEqual(old);
      const path = join(cwd, ".agents/caecilia-engineering.lock.json");
      expect(await readFile(path, "utf8")).toBe(
        `${JSON.stringify(old, null, 2)}\n`,
      );
      for (const body of [
        "broken",
        '{"lockfileVersion":2}',
        JSON.stringify({ ...old, packs: { first: {} } }),
      ]) {
        await writeFile(path, body);
        await expect(readLockfile(cwd)).rejects.toThrow(
          body === "broken" ? "LOCKFILE_READ" : "INVALID_LOCKFILE",
        );
      }
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  });

  it("rejects non-directory ancestors without writing", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "caecilia-lock-test-"));
    try {
      await mkdir(join(cwd, "nested"));
      await writeFile(join(cwd, ".agents"), "keep");
      await expect(writeLockfile(cwd, old)).rejects.toThrow(
        "UNSAFE_DESTINATION",
      );
      expect(await readFile(join(cwd, ".agents"), "utf8")).toBe("keep");
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  });
});
