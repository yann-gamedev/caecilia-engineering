import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { EnvHttpProxyAgent } from "undici";
import { withDownloads } from "../src/core/download.js";
import type { InstallPlan, Pack } from "../src/types.js";
import { tarResponse } from "./fixtures/make-tarball.js";

export const pack: Pack = {
  id: "test",
  name: "Test",
  repo: "owner/repo",
  ref: "a".repeat(40),
  license: { spdx: "MIT", files: ["LICENSE"] },
  selectable: false,
  description: { en: "Test", id: "Tes" },
  skills: [{ name: "test", path: "skills/test" }],
};
export const plan: InstallPlan = {
  lang: "en",
  cwd: process.cwd(),
  targets: [".agents/skills", ".claude/skills"],
  items: [{ pack, skills: pack.skills, autoAdded: [] }],
  force: false,
  dryRun: false,
  interactive: false,
};
const good = () =>
  tarResponse([
    { path: "repo-sha/skills/test/SKILL.md", body: "original" },
    { path: "repo-sha/LICENSE", body: "license" },
    { path: "repo-sha/unwanted.txt", body: "ignored" },
  ]);

describe("downloads", () => {
  it("uses pinned URL/headers, filters files, deduplicates and cleans staging", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () => good());
    let staging = "";
    await withDownloads(
      { ...plan, items: [...plan.items, ...plan.items] },
      "1.0.0",
      async ({ root, repos }) => {
        staging = root;
        const repo = repos.get(pack)!;
        expect(await readFile(join(repo, "skills/test/SKILL.md"), "utf8")).toBe(
          "original",
        );
        await expect(access(join(repo, "unwanted.txt"))).rejects.toThrow();
      },
      { fetch, env: { GITHUB_TOKEN: "token" } },
    );
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledWith(
      `https://codeload.github.com/owner/repo/tar.gz/${pack.ref}`,
      expect.objectContaining({
        headers: {
          "User-Agent": "caecilia-engineering/1.0.0",
          Authorization: "Bearer token",
        },
        signal: expect.any(AbortSignal),
      }),
    );
    await expect(access(staging)).rejects.toThrow();
  });

  it("configures proxy dispatcher without auth when token missing", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () => good());
    await withDownloads(plan, "1", async () => {}, {
      fetch,
      env: { HTTPS_PROXY: "http://localhost:1234" },
    });
    const init = fetch.mock.calls[0]![1] as RequestInit & {
      dispatcher: unknown;
    };
    expect(init.dispatcher).toBeInstanceOf(EnvHttpProxyAgent);
    expect(init.headers).toEqual({ "User-Agent": "caecilia-engineering/1" });
  });

  it("retries 503, 429, then succeeds with 1s/3s backoff", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockImplementationOnce(async () => good());
    const sleep = vi.fn().mockResolvedValue(undefined);
    await withDownloads(plan, "1", async () => {}, { fetch, sleep, env: {} });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[1000], [3000]]);
  });

  it("retries network errors but stops after three attempts", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockRejectedValue(new TypeError("offline"));
    const sleep = vi.fn().mockResolvedValue(undefined);
    await expect(
      withDownloads(plan, "1", async () => {}, { fetch, sleep, env: {} }),
    ).rejects.toThrow("network request failed");
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it.each([404, 403])("does not retry HTTP %s", async (status) => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(new Response(null, { status }));
    await expect(
      withDownloads(plan, "1", async () => {}, { fetch, env: {} }),
    ).rejects.toThrow(
      status === 404 ? "repository or commit not found" : "HTTP 403",
    );
    expect(fetch).toHaveBeenCalledOnce();
  });

  it.each([
    "../escape",
    "root/../escape",
    "/absolute",
    "C:/absolute",
    "root/skills/test/../../escape",
    "root\\..\\escape",
  ])("rejects unsafe entry %s", async (path) => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () => tarResponse([{ path, body: "bad" }]));
    await expect(
      withDownloads(plan, "1", async () => {}, { fetch, env: {} }),
    ).rejects.toThrow("Unsafe relative path");
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("skips symlinks/hardlinks and warns once per affected pack", async () => {
    const onSkippedLinks = vi.fn();
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () =>
        tarResponse([
          { path: "root/skills/test/SKILL.md", body: "original" },
          { path: "root/LICENSE", body: "license" },
          {
            path: "root/skills/test/link",
            type: "SymbolicLink",
            linkpath: "outside",
          },
          {
            path: "root/skills/test/hard",
            type: "Link",
            linkpath: "root/LICENSE",
          },
        ]),
      );
    await withDownloads(
      plan,
      "1",
      async ({ repos }) => {
        await expect(
          access(join(repos.get(pack)!, "skills/test/link")),
        ).rejects.toThrow();
        await expect(
          access(join(repos.get(pack)!, "skills/test/hard")),
        ).rejects.toThrow();
      },
      { fetch, env: {}, onSkippedLinks },
    );
    expect(onSkippedLinks).toHaveBeenCalledExactlyOnceWith(pack);
  });

  it("fails on missing expected SKILL.md", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () =>
        tarResponse([{ path: "root/LICENSE", body: "license" }]),
      );
    await expect(
      withDownloads(plan, "1", async () => {}, { fetch, env: {} }),
    ).rejects.toThrow("upstream layout changed: skills/test");
  });

  it("uses a 60s timeout and retries timed-out attempts", async () => {
    const timeout = vi
      .spyOn(AbortSignal, "timeout")
      .mockImplementation(() => AbortSignal.abort());
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () => good());
    const sleep = vi.fn().mockResolvedValue(undefined);
    try {
      await expect(
        withDownloads(plan, "1", async () => {}, { fetch, sleep, env: {} }),
      ).rejects.toThrow("network stream failed");
      expect(timeout.mock.calls).toEqual([[60_000], [60_000], [60_000]]);
    } finally {
      timeout.mockRestore();
    }
  });

  it("retries interrupted response streams with clean staging", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        new Response(
          new ReadableStream({
            start(controller) {
              controller.error(new TypeError("connection reset"));
            },
          }),
        ),
      )
      .mockImplementationOnce(async () => good());
    await withDownloads(
      plan,
      "1",
      async ({ repos }) => {
        expect(
          await readFile(
            join(repos.get(pack)!, "skills/test/SKILL.md"),
            "utf8",
          ),
        ).toBe("original");
      },
      { fetch, env: {}, sleep: vi.fn().mockResolvedValue(undefined) },
    );
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("cleans staging when consumer fails", async () => {
    let root = "";
    await expect(
      withDownloads(
        plan,
        "1",
        async (downloads) => {
          root = downloads.root;
          throw new Error("assembly failure");
        },
        {
          fetch: vi
            .fn<typeof globalThis.fetch>()
            .mockImplementation(async () => good()),
          env: {},
        },
      ),
    ).rejects.toThrow("assembly failure");
    await expect(access(root)).rejects.toThrow();
  });
});
