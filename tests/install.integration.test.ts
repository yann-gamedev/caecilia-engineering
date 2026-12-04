import {
  cp,
  lstat,
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { install } from "../src/core/install.js";
import { readLockfile } from "../src/core/lockfile.js";
import { CancelError } from "../src/errors.js";
import type { InstallPlan, Pack, Registry } from "../src/types.js";
import { tarResponse } from "./fixtures/make-tarball.js";

const pack: Pack = {
  id: "test",
  name: "Test",
  repo: "owner/repo",
  ref: "a".repeat(40),
  license: {
    spdx: "CC-BY-4.0",
    files: ["LICENSE", "NOTICE"],
    attribution: "Original author. Not modified.",
  },
  selectable: false,
  description: { en: "Test", id: "Tes" },
  skills: [
    { name: "first", path: "skills/first" },
    { name: "second", path: "skills/second" },
  ],
};
const registry: Registry = {
  registryVersion: 1,
  updatedAt: "2026-12-04",
  packs: [pack],
};
const fixture = () =>
  tarResponse([
    { path: "root/skills/first/SKILL.md", body: "# First\nUpstream bytes\r\n" },
    { path: "root/skills/first/LICENSE", body: "nested license" },
    { path: "root/skills/first/scripts/run.txt", body: "script bytes" },
    { path: "root/skills/second/SKILL.md", body: "# Second" },
    { path: "root/LICENSE", body: "root license" },
    { path: "root/NOTICE", body: "root notice" },
  ]);

async function snapshot(root: string): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  async function visit(dir: string, prefix: string) {
    for (const name of (await readdir(dir)).sort()) {
      const path = join(dir, name);
      const key = `${prefix}${name}`;
      const stat = await lstat(path);
      if (stat.isDirectory()) {
        result[`${key}/`] = "directory";
        await visit(path, `${key}/`);
      } else result[key] = (await readFile(path)).toString("base64");
    }
  }
  await visit(root, "");
  return result;
}

let cwd: string;
let plan: InstallPlan;
const fetch = vi.fn<typeof globalThis.fetch>();
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), "caecilia-install-test-"));
  plan = {
    lang: "en",
    cwd,
    targets: [".agents/skills", ".claude/skills"],
    items: [{ pack, skills: pack.skills, autoAdded: [] }],
    force: false,
    dryRun: false,
    interactive: false,
  };
  fetch.mockReset().mockImplementation(async () => fixture());
});
afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});
const options = () => ({ fetch, env: {} });

describe("install integration", () => {
  it("installs upstream bytes, nested content, licenses and attribution in both targets", async () => {
    const result = await install(plan, registry, "1.0.0", options());
    for (const target of plan.targets) {
      expect(await readFile(join(cwd, target, "first/SKILL.md"), "utf8")).toBe(
        "# First\nUpstream bytes\r\n",
      );
      expect(await readFile(join(cwd, target, "first/LICENSE"), "utf8")).toBe(
        "nested license",
      );
      expect(await readFile(join(cwd, target, "second/LICENSE"), "utf8")).toBe(
        "root license",
      );
      expect(
        await readFile(join(cwd, target, "first/scripts/run.txt"), "utf8"),
      ).toBe("script bytes");
      expect(await readFile(join(cwd, target, "first/NOTICE"), "utf8")).toBe(
        "root notice",
      );
      expect(
        await readFile(join(cwd, target, "second/ATTRIBUTION.md"), "utf8"),
      ).toBe(pack.license.attribution);
    }
    expect(result.lockfile?.packs.test).toMatchObject({
      ref: pack.ref,
      targets: plan.targets,
      skills: ["first", "second"],
    });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("skips conflicts non-interactively, warns, and preserves lockfile metadata", async () => {
    await install(plan, registry, "1", options());
    await writeFile(join(cwd, ".agents/skills/first/SKILL.md"), "user version");
    const before = await snapshot(cwd);
    const onSkipped = vi.fn();
    await install(plan, registry, "2", { ...options(), onSkipped });
    expect(onSkipped).toHaveBeenCalledTimes(4);
    expect(await snapshot(cwd)).toEqual(before);
  });

  it("--force overwrites without prompting", async () => {
    await install(plan, registry, "1", options());
    await writeFile(join(cwd, ".agents/skills/first/custom.txt"), "remove");
    const prompt = vi.fn();
    await install({ ...plan, force: true, interactive: true }, registry, "2", {
      ...options(),
      prompt,
    });
    expect(prompt).not.toHaveBeenCalled();
    await expect(
      readFile(join(cwd, ".agents/skills/first/custom.txt")),
    ).rejects.toThrow();
  });

  it.each(["skipAll", "overwriteAll"] as const)(
    "honors %s across both targets",
    async (choice) => {
      await install(plan, registry, "1", options());
      const prompt = vi.fn().mockResolvedValue(choice);
      const result = await install(
        { ...plan, interactive: true },
        registry,
        "2",
        { ...options(), prompt },
      );
      expect(prompt).toHaveBeenCalledOnce();
      expect(prompt.mock.calls[0]![0]).toMatchObject({
        ours: true,
        defaultChoice: "overwrite",
      });
      expect(
        result.actions.every(
          (action) =>
            action.action === (choice === "skipAll" ? "skip" : "overwrite"),
        ),
      ).toBe(true);
    },
  );

  it("defaults unknown conflicts to skip and excludes skipped skills from new lockfile", async () => {
    await mkdir(join(cwd, ".agents/skills/first"), { recursive: true });
    await writeFile(join(cwd, ".agents/skills/first/SKILL.md"), "mine");
    const prompt = vi.fn().mockResolvedValue("skip");
    await install(
      { ...plan, interactive: true, targets: [".agents/skills"] },
      registry,
      "1",
      { ...options(), prompt },
    );
    expect(prompt.mock.calls[0]![0]).toMatchObject({
      ours: false,
      defaultChoice: "skip",
    });
    expect((await readLockfile(cwd))?.packs.test?.skills).toEqual(["second"]);
  });

  it("dry run detects actions without changing any project bytes", async () => {
    await install(plan, registry, "1", options());
    const before = await snapshot(cwd);
    const onAction = vi.fn();
    const result = await install(
      { ...plan, force: true, dryRun: true },
      registry,
      "2",
      { ...options(), onAction },
    );
    expect(result.actions.map((action) => action.action)).toEqual([
      "overwrite",
      "overwrite",
      "overwrite",
      "overwrite",
    ]);
    expect(onAction).toHaveBeenCalledTimes(4);
    expect(await snapshot(cwd)).toEqual(before);
  });

  it("a second-repo download failure writes nothing, despite first-repo staging success", async () => {
    await writeFile(join(cwd, "keep.txt"), "existing project bytes");
    const before = await snapshot(cwd);
    const second = { ...pack, id: "other", repo: "owner/other" };
    fetch
      .mockReset()
      .mockResolvedValueOnce(fixture())
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(
      install(
        {
          ...plan,
          items: [
            ...plan.items,
            { pack: second, skills: second.skills, autoAdded: [] },
          ],
        },
        { ...registry, packs: [pack, second] },
        "1",
        options(),
      ),
    ).rejects.toThrow("repository or commit not found");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(await snapshot(cwd)).toEqual(before);
    expect(await readdir(cwd)).toEqual(["keep.txt"]);
  });

  it("missing SKILL.md aborts before creating target directories or lockfile", async () => {
    fetch.mockImplementation(async () =>
      tarResponse([{ path: "root/LICENSE", body: "license" }]),
    );
    await expect(install(plan, registry, "1", options())).rejects.toThrow(
      "upstream layout changed",
    );
    expect(await snapshot(cwd)).toEqual({});
  });

  it("prompt cancellation writes nothing", async () => {
    await install(plan, registry, "1", options());
    const before = await snapshot(cwd);
    const prompt = vi
      .fn()
      .mockResolvedValueOnce("overwrite")
      .mockRejectedValueOnce(new CancelError());
    await expect(
      install({ ...plan, interactive: true }, registry, "2", {
        ...options(),
        prompt,
      }),
    ).rejects.toBeInstanceOf(CancelError);
    expect(await snapshot(cwd)).toEqual(before);
  });

  it("abort before the commit boundary writes nothing", async () => {
    const controller = new AbortController();
    const commit = { projectMutated: false, written: [], signals: 0 };
    const prompt = vi.fn(async () => {
      controller.abort(new CancelError());
      return "overwrite" as const;
    });
    await mkdir(join(cwd, ".agents/skills/first"), { recursive: true });
    const before = await snapshot(cwd);
    await expect(
      install({ ...plan, interactive: true }, registry, "1", {
        ...options(),
        signal: controller.signal,
        commit,
        prompt,
      }),
    ).rejects.toBeInstanceOf(CancelError);
    expect(commit.projectMutated).toBe(false);
    expect(await snapshot(cwd)).toEqual(before);
  });

  it("first SIGINT after the boundary is deferred: all copies and lockfile complete", async () => {
    const commit = {
      projectMutated: false,
      written: [] as string[],
      signals: 0,
    };
    const copy = async (source: string, destination: string) => {
      expect(commit.projectMutated).toBe(true);
      commit.signals = 1;
      await cp(source, destination, { recursive: true });
    };
    await install(plan, registry, "1", { ...options(), commit, copy });
    expect(commit.written).toEqual([
      ".agents/skills/first",
      ".agents/skills/second",
      ".claude/skills/first",
      ".claude/skills/second",
    ]);
    expect((await readLockfile(cwd))?.packs.test).toMatchObject({
      targets: plan.targets,
      skills: ["first", "second"],
    });
  });

  it("second SIGINT finishes the in-flight skill, stops before the next, records completed", async () => {
    const commit = {
      projectMutated: false,
      written: [] as string[],
      signals: 0,
    };
    const copy = async (source: string, destination: string) => {
      commit.signals++;
      await cp(source, destination, { recursive: true });
    };
    await install(plan, registry, "1", { ...options(), commit, copy });
    expect(commit.written).toEqual([
      ".agents/skills/first",
      ".agents/skills/second",
    ]);
    await expect(lstat(join(cwd, ".claude"))).rejects.toThrow();
    expect((await readLockfile(cwd))?.packs.test).toMatchObject({
      targets: [".agents/skills"],
      skills: ["first", "second"],
    });
  });

  it("no backup copies are made in staging during overwrite", async () => {
    await install(plan, registry, "1", options());
    const seen: string[] = [];
    const copy = async (source: string, destination: string) => {
      seen.push(...(await readdir(join(source, "..", ".."))));
      await cp(source, destination, { recursive: true });
    };
    await install({ ...plan, force: true }, registry, "2", {
      ...options(),
      copy,
    });
    expect(seen.some((name) => name.startsWith("backup-"))).toBe(false);
  });

  it("copy failure preserves completed skills and records only completed writes", async () => {
    const copy = vi
      .fn()
      .mockImplementationOnce(async (source: string, destination: string) =>
        cp(source, destination, { recursive: true }),
      )
      .mockRejectedValueOnce(new Error("disk full"));
    await expect(
      install(plan, registry, "1", { ...options(), copy }),
    ).rejects.toThrow("Installation copy failed");
    const lock = await readLockfile(cwd);
    expect(lock?.packs.test?.skills).toEqual(["first"]);
    expect(lock?.packs.test?.targets).toEqual([".agents/skills"]);
    expect(
      await readFile(join(cwd, ".agents/skills/first/SKILL.md"), "utf8"),
    ).toContain("Upstream bytes");
  });

  it("rejects a junction escaping cwd without modifying its target", async () => {
    const outside = await mkdtemp(join(tmpdir(), "caecilia-outside-test-"));
    try {
      await writeFile(join(outside, "keep"), "outside bytes");
      await symlink(outside, join(cwd, ".agents"), "junction");
      await expect(install(plan, registry, "1", options())).rejects.toThrow(
        "Cannot read lockfile",
      );
      expect(await snapshot(outside)).toEqual({
        keep: Buffer.from("outside bytes").toString("base64"),
      });
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });

  it("rejects attribution collisions without modifying upstream or project", async () => {
    fetch.mockImplementation(async () =>
      tarResponse([
        { path: "root/skills/first/SKILL.md", body: "original" },
        {
          path: "root/skills/first/ATTRIBUTION.md",
          body: "upstream attribution",
        },
        { path: "root/LICENSE", body: "license" },
        { path: "root/NOTICE", body: "notice" },
      ]),
    );
    await expect(
      install(
        {
          ...plan,
          items: [{ pack, skills: [pack.skills[0]!], autoAdded: [] }],
        },
        registry,
        "1",
        options(),
      ),
    ).rejects.toThrow("Attribution collision");
    expect(await snapshot(cwd)).toEqual({});
  });
});
