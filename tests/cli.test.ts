import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { makeTarball } from "./fixtures/make-tarball.js";
import * as pty from "node-pty";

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
  it.each(["first", "second", "cleanup"])(
    "%s SIGINT retains commit state through cleanup and exits 130",
    async (mode) => {
      const root = await mkdtemp(join(tmpdir(), "caecilia-signal-test-"));
      const cwd = join(root, "project");
      const temp = join(root, "tmp");
      await mkdir(cwd);
      await mkdir(temp);
      await writeFile(
        join(root, "fixture.tgz"),
        makeTarball([
          { path: "root/LICENSE", body: "license" },
          { path: "root/skills/productivity/grill-me/SKILL.md", body: "first" },
          {
            path: "root/skills/productivity/grilling/SKILL.md",
            body: "second",
          },
        ]),
      );
      try {
        const result = spawnSync(
          process.execPath,
          [
            "--import",
            pathToFileURL(resolve("tests/fixtures/cli-preload.mjs")).href,
            "dist/cli.js",
            "--yes",
            "--lang=en",
            "--target=both",
            "--packs=grill-me",
            "--cwd",
            cwd,
          ],
          {
            encoding: "utf8",
            env: {
              ...process.env,
              NO_COLOR: "1",
              TMP: temp,
              TEMP: temp,
              TMPDIR: temp,
              CAECILIA_TEST_ROOT: root,
              CAECILIA_TEST_MODE: mode,
            },
          },
        );
        const output = result.stdout + result.stderr;
        expect(result.status, output).toBe(130);
        expect(output).toContain(
          "Cancellation requested. Finishing installation",
        );
        expect(output).not.toContain("Cancelled. Nothing was written.");
        if (mode === "second") {
          expect(output).toContain(
            "Fully written so far: [.agents/skills/grill-me]",
          );
          expect(output).not.toContain("Installation and lockfile completed");
          expect(await readdir(cwd)).toEqual([".agents"]);
        } else
          expect(output).toContain(
            "Installation and lockfile completed after cancellation",
          );
        const lock = JSON.parse(
          await readFile(
            join(cwd, ".agents/caecilia-engineering.lock.json"),
            "utf8",
          ),
        );
        expect(lock.packs["grill-me"].skills).toEqual(["grill-me", "grilling"]);
        expect(lock.packs["grill-me"].targets).toEqual(
          mode === "second"
            ? [".agents/skills"]
            : [".agents/skills", ".claude/skills"],
        );
        expect(await readdir(temp)).toEqual([]);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  );
  it("real PTY Ctrl+C during download exits 130 and removes staging", async () => {
    const root = await mkdtemp(join(tmpdir(), "caecilia-pty-test-"));
    const cwd = join(root, "project");
    const temp = join(root, "tmp");
    await mkdir(cwd);
    await mkdir(temp);
    const terminal = pty.spawn(
      process.execPath,
      [
        "--import",
        pathToFileURL(resolve("tests/fixtures/cli-preload.mjs")).href,
        resolve("dist/cli.js"),
        "--yes",
        "--lang=en",
        "--target=agents",
        "--packs=grill-me",
        "--cwd",
        cwd,
      ],
      {
        name: "xterm-color",
        cols: 120,
        rows: 30,
        cwd: process.cwd(),
        env: {
          ...process.env,
          NO_COLOR: "1",
          TMP: temp,
          TEMP: temp,
          TMPDIR: temp,
          CAECILIA_TEST_ROOT: root,
          CAECILIA_TEST_MODE: "download",
        },
      },
    );
    let output = "";
    let sent = false;
    try {
      const exit = await new Promise<number>((resolve, reject) => {
        const timeout = setTimeout(() => {
          terminal.kill();
          reject(new Error(output));
        }, 10000);
        terminal.onData((data) => {
          output += data;
          if (!sent && output.includes("FETCH_READY")) {
            sent = true;
            terminal.write("\u0003");
          }
        });
        terminal.onExit(({ exitCode }) => {
          clearTimeout(timeout);
          resolve(exitCode);
        });
      });
      expect(sent).toBe(true);
      expect(exit, output).toBe(130);
      expect(output).toContain("Cancelled. Nothing was written.");
      expect(await readdir(cwd)).toEqual([]);
      expect(await readdir(temp)).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 15000);
  it("failed overwrite removal reports partial install even before any copy", async () => {
    const root = await mkdtemp(join(tmpdir(), "caecilia-remove-test-"));
    const cwd = join(root, "project");
    const temp = join(root, "tmp");
    await mkdir(join(cwd, ".agents/skills/grill-me"), { recursive: true });
    await mkdir(temp);
    await writeFile(join(cwd, ".agents/skills/grill-me/SKILL.md"), "old bytes");
    await writeFile(
      join(cwd, ".agents/skills/grill-me/keep.txt"),
      "still here",
    );
    await writeFile(
      join(root, "fixture.tgz"),
      makeTarball([
        { path: "root/LICENSE", body: "license" },
        { path: "root/skills/productivity/grill-me/SKILL.md", body: "first" },
        { path: "root/skills/productivity/grilling/SKILL.md", body: "second" },
      ]),
    );
    try {
      const result = spawnSync(
        process.execPath,
        [
          "--import",
          pathToFileURL(resolve("tests/fixtures/cli-preload.mjs")).href,
          "dist/cli.js",
          "--yes",
          "--force",
          "--lang=en",
          "--target=agents",
          "--packs=grill-me",
          "--cwd",
          cwd,
        ],
        {
          encoding: "utf8",
          env: {
            ...process.env,
            NO_COLOR: "1",
            TMP: temp,
            TEMP: temp,
            TMPDIR: temp,
            CAECILIA_TEST_ROOT: root,
            CAECILIA_TEST_MODE: "remove",
          },
        },
      );
      const output = result.stdout + result.stderr;
      expect(result.status, output).toBe(1);
      expect(output).toContain(
        "Installation may be incomplete. Fully written skills: []",
      );
      expect(output).not.toContain("Nothing was written to your project.");
      expect(await readdir(join(cwd, ".agents/skills/grill-me"))).toEqual([
        "keep.txt",
      ]);
      expect(await readdir(temp)).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it.each([
    ["not-found", "Repositori atau commit yang ditetapkan tidak ditemukan"],
    ["lockfile", "Tidak bisa menulis lockfile"],
    ["copy", "Tidak bisa memasang skill"],
    ["both", "Tidak bisa memasang skill"],
    ["cancel-lockfile", "Tidak bisa menulis lockfile"],
  ])(
    "Indonesian %s error renders once without English application copy",
    async (mode, message) => {
      const root = await mkdtemp(join(tmpdir(), "caecilia-error-test-"));
      const cwd = join(root, "project");
      const temp = join(root, "tmp");
      await mkdir(cwd);
      await mkdir(temp);
      await writeFile(
        join(root, "fixture.tgz"),
        makeTarball([
          { path: "root/LICENSE", body: "license" },
          { path: "root/skills/productivity/grill-me/SKILL.md", body: "first" },
          {
            path: "root/skills/productivity/grilling/SKILL.md",
            body: "second",
          },
        ]),
      );
      try {
        const result = spawnSync(
          process.execPath,
          [
            "--import",
            pathToFileURL(resolve("tests/fixtures/cli-preload.mjs")).href,
            "dist/cli.js",
            "--yes",
            "--lang=id",
            "--target=agents",
            "--packs=grill-me",
            "--cwd",
            cwd,
          ],
          {
            encoding: "utf8",
            env: {
              ...process.env,
              NO_COLOR: "1",
              TMP: temp,
              TEMP: temp,
              TMPDIR: temp,
              CAECILIA_TEST_ROOT: root,
              CAECILIA_TEST_MODE: mode,
            },
          },
        );
        const output = result.stdout + result.stderr;
        expect(result.status, output).toBe(
          mode === "cancel-lockfile" ? 130 : 1,
        );
        expect(output).toContain(message);
        expect(output.split(message)).toHaveLength(2);
        expect(output).not.toMatch(
          /Download failed|Operation failed|Could not|Installation|Nothing was written|Repository or pinned/,
        );
        if (["both", "cancel-lockfile", "lockfile"].includes(mode)) {
          expect(output).toContain("Tidak bisa menulis lockfile");
          expect(output.split("LOCKFILE_ATTEMPT")).toHaveLength(2);
        }
        if (mode === "cancel-lockfile") {
          expect(output).toContain("Sudah tersalin lengkap sejauh ini: []");
          expect(output).not.toContain("Pemasangan dan lockfile selesai");
        }
        if (mode !== "not-found")
          expect(output).toContain("Pemasangan mungkin belum lengkap");
        expect(await readdir(temp)).toEqual([]);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  );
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
  it.each([
    ["--lang", "id", "--unknown"],
    ["--lang=id", "--target"],
  ])("prints Indonesian parser error for %j", (...args) => {
    const result = run(...args);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Argumen tidak valid");
    expect(result.stderr).not.toContain("Invalid arguments");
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
