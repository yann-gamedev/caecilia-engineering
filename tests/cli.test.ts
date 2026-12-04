import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  execFileSync(process.execPath, ["node_modules/tsup/dist/cli-default.js"], {
    stdio: "pipe",
  });
});
const run = (...args: string[]) =>
  spawnSync(process.execPath, ["dist/cli.js", ...args], {
    encoding: "utf8",
    input: "",
    env: { ...process.env, NO_COLOR: "1" },
  });

describe("built CLI", () => {
  it("prints help/version without a TTY", () => {
    const help = run("--help");
    expect(help.status).toBe(0);
    expect(help.stdout).toContain("Usage: caecilia-engineering");
    expect(help.stdout).toContain("--superpowers");
    expect(help.stdout).not.toContain(String.fromCharCode(27));
    expect(run("--version").stdout.trim()).toBe("1.0.0");
  });
  it("exits 2 without an interactive terminal", () => {
    const result = run();
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("No interactive terminal detected.");
  });
  it("prints usage errors with exit 2", () => {
    const result = run("--yes");
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("--packs is required with --yes.");
    expect(result.stderr).toContain("Usage:");
  });
  it("lists Indonesian text and clean machine JSON without prompts", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "caecilia-cli-test-"));
    try {
      const text = run("list", "--lang", "id", "--cwd", cwd);
      expect(text.status).toBe(0);
      expect(text.stdout).toContain("daftar pack");
      const json = run("list", "--json", "--cwd", cwd);
      expect(json.status).toBe(0);
      const data = JSON.parse(json.stdout) as {
        packs: { installed: unknown }[];
      };
      expect(data.packs).toHaveLength(8);
      expect(data.packs.every((pack) => pack.installed === null)).toBe(true);
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  });
});
