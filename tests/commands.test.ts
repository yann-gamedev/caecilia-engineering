import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseArgs } from "../src/args.js";
import { loadRegistry } from "../src/core/registry.js";
import { resolvePack } from "../src/core/resolve.js";
import { CancelError } from "../src/errors.js";
import type { InstallPlan } from "../src/types.js";
import * as ui from "../src/ui/prompts.js";
import { install } from "../src/core/install.js";
import { installCommand } from "../src/commands/install.js";
import { summary } from "../src/ui/format.js";

vi.mock("../src/ui/prompts.js", () => ({
  language: vi.fn().mockResolvedValue("id"),
  target: vi.fn().mockResolvedValue("both"),
  packs: vi.fn().mockResolvedValue(["superpowers"]),
  superpowers: vi.fn().mockResolvedValue(["writing-skills"]),
  confirm: vi.fn().mockResolvedValue(true),
  intro: vi.fn(),
  note: vi.fn(),
  outro: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  conflict: vi.fn(),
  progress: vi.fn(),
}));
vi.mock("../src/core/install.js", () => ({
  install: vi.fn().mockResolvedValue({ actions: [], lockfile: undefined }),
}));
const registry = await loadRegistry();
beforeEach(() => {
  vi.clearAllMocks();
});

describe("command flow", () => {
  it("asks language, target, packs, custom skills, summary, confirmation in order", async () => {
    await installCommand(
      parseArgs([], registry),
      registry,
      "1",
      new AbortController().signal,
      vi.fn(),
    );
    const calls = [
      ui.language,
      ui.intro,
      ui.target,
      ui.packs,
      ui.superpowers,
      ui.note,
      ui.confirm,
      install,
    ];
    const order = calls.map((fn) => vi.mocked(fn).mock.invocationCallOrder[0]!);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    const plan = vi.mocked(install).mock.calls[0]![0];
    expect(plan.targets).toEqual([".agents/skills", ".claude/skills"]);
    expect(plan.items[0]!.autoAdded).toEqual(["test-driven-development"]);
  });
  it("flags skip their screens and --yes skips summary/confirmation", async () => {
    const options = parseArgs(
      [
        "--yes",
        "--dry-run",
        "--lang",
        "en",
        "--target",
        "agents",
        "--packs",
        "superpowers",
        "--superpowers",
        "core",
      ],
      registry,
    );
    await installCommand(
      options,
      registry,
      "1",
      new AbortController().signal,
      vi.fn(),
    );
    for (const fn of [
      ui.language,
      ui.target,
      ui.packs,
      ui.superpowers,
      ui.confirm,
      ui.note,
    ])
      expect(fn).not.toHaveBeenCalled();
    expect(vi.mocked(install).mock.calls[0]![0].items[0]!.skills).toHaveLength(
      9,
    );
    expect(ui.outro).toHaveBeenCalledWith("Dry run: nothing was written.");
  });
  it("declining confirmation cancels before any downloads", async () => {
    vi.mocked(ui.confirm).mockResolvedValueOnce(false);
    await expect(
      installCommand(
        parseArgs([], registry),
        registry,
        "1",
        new AbortController().signal,
        vi.fn(),
      ),
    ).rejects.toBeInstanceOf(CancelError);
    expect(install).not.toHaveBeenCalled();
  });
  it("summary includes counts, auto-added skills and registry warnings", () => {
    const plan: InstallPlan = {
      lang: "en",
      cwd: process.cwd(),
      targets: [".agents/skills"],
      items: [resolvePack(registry.packs[0]!, "core")],
      force: false,
      dryRun: false,
      interactive: true,
    };
    const text = summary(plan);
    expect(text).toContain("Total: 9 skills from 1 packs");
    expect(text).toContain("added automatically:");
    expect(text).toContain("session-start hook");
  });
});
