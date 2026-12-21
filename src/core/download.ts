import { mkdtemp, mkdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import { extract } from "tar";
import { EnvHttpProxyAgent } from "undici";
import { CoreError, rawReason } from "../errors.js";
import type { InstallPlan, Pack, PlanItem } from "../types.js";
import { relativePath } from "./paths.js";

export interface DownloadOptions {
  signal?: AbortSignal;
  onDownloadStart?: (pack: Pack) => void;
  onDownloadDone?: (pack: Pack) => void;
  onDownloadError?: (pack: Pack, error: unknown) => void;
  fetch?: typeof globalThis.fetch;
  env?: NodeJS.ProcessEnv;
  sleep?: (ms: number) => Promise<unknown>;
  onSkippedLinks?: (pack: Pack) => void;
}

export interface Downloads {
  root: string;
  repos: Map<Pack, string>;
}

class RetryError extends Error {
  constructor(readonly failure: unknown) {
    super("RETRY", { cause: failure });
  }
}

export async function withDownloads<T>(
  plan: InstallPlan,
  version: string,
  run: (downloads: Downloads) => Promise<T>,
  options: DownloadOptions = {},
): Promise<T> {
  const root = await mkdtemp(join(tmpdir(), "caecilia-"));
  let proxy: EnvHttpProxyAgent | undefined;
  try {
    const env = options.env ?? process.env;
    if (env.HTTPS_PROXY || env.HTTP_PROXY) {
      proxy = new EnvHttpProxyAgent({
        ...(env.HTTPS_PROXY ? { httpsProxy: env.HTTPS_PROXY } : {}),
        ...(env.HTTP_PROXY ? { httpProxy: env.HTTP_PROXY } : {}),
      });
    }
    const groups = new Map<string, PlanItem[]>();
    for (const item of plan.items) {
      const key = JSON.stringify([item.pack.repo, item.pack.ref]);
      const group = groups.get(key) ?? [];
      group.push(item);
      groups.set(key, group);
    }
    const repos = new Map<Pack, string>();
    for (const group of groups.values()) {
      const directory = join(root, `repo-${repos.size}`);
      options.signal?.throwIfAborted();
      options.onDownloadStart?.(group[0]!.pack);
      try {
        await download(group, directory, version, env, proxy, options);
        options.onDownloadDone?.(group[0]!.pack);
      } catch (error) {
        options.onDownloadError?.(group[0]!.pack, error);
        throw error;
      }
      for (const { pack } of group) repos.set(pack, directory);
    }
    return await run({ root, repos });
  } finally {
    try {
      if (proxy) await proxy.close();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }
}

async function download(
  items: PlanItem[],
  directory: string,
  version: string,
  env: NodeJS.ProcessEnv,
  proxy: EnvHttpProxyAgent | undefined,
  options: DownloadOptions,
): Promise<void> {
  const pack = items[0]!.pack;
  if (!/^[\w.-]+\/[\w.-]+$/.test(pack.repo) || !/^[0-9a-f]{40}$/.test(pack.ref))
    throw new CoreError("INVALID_DOWNLOAD_SOURCE", { repo: pack.repo });
  const skills = items.flatMap((item) =>
    item.skills.map((skill) => relativePath(skill.path)),
  );
  const licenses = items.flatMap((item) =>
    item.pack.license.files.map(relativePath),
  );
  const warned = new Set<Pack>();
  for (let attempt = 0; attempt < 3; attempt++) {
    await rm(directory, { recursive: true, force: true });
    await mkdir(directory);
    try {
      options.signal?.throwIfAborted();
      const timeout = AbortSignal.timeout(60_000);
      const signal = options.signal
        ? AbortSignal.any([timeout, options.signal])
        : timeout;
      const init = {
        signal,
        headers: {
          "User-Agent": `caecilia-engineering/${version}`,
          ...(env.GITHUB_TOKEN
            ? { Authorization: `Bearer ${env.GITHUB_TOKEN}` }
            : {}),
        },
        ...(proxy ? { dispatcher: proxy } : {}),
      };
      let response: Response;
      try {
        response = await (options.fetch ?? globalThis.fetch)(
          `https://codeload.github.com/${pack.repo}/tar.gz/${pack.ref}`,
          // Node's bundled undici types and installed undici differ; dispatcher API is shared.
          init as unknown as RequestInit,
        );
      } catch (cause) {
        throw new RetryError(
          new CoreError(
            "NETWORK_REQUEST",
            { reason: rawReason(cause) },
            { cause },
          ),
        );
      }
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 404)
          throw new CoreError("DOWNLOAD_NOT_FOUND", { repo: pack.repo });
        if (response.status === 429 || response.status >= 500)
          throw new RetryError(`HTTP ${response.status}`);
        throw new CoreError("DOWNLOAD_FAILED", {
          repo: pack.repo,
          reason: `HTTP ${response.status}`,
        });
      }
      if (!response.body)
        throw new RetryError(new CoreError("DOWNLOAD_EMPTY_BODY"));
      let unsafe: unknown;
      // tar 8 has no abort hook: destroy the input to stop extraction.
      const stop = new AbortController();
      const input = Readable.fromWeb(
        response.body as Parameters<typeof Readable.fromWeb>[0],
        { signal: AbortSignal.any([signal, stop.signal]) },
      );
      const extraction = extract({
        input,
        cwd: directory,
        strip: 1,
        strict: true,
        filter: (path, entry) => {
          try {
            // Inspect original entry before strip/normalization can erase traversal.
            const normalized = relativePath(path);
            const pathInRepo = normalized.split("/").slice(1).join("/");
            if (!pathInRepo) return false;
            if (!("type" in entry)) return false;
            if (entry.type === "SymbolicLink" || entry.type === "Link") {
              for (const { pack, skills } of items) {
                const relevant =
                  skills.some(
                    (skill) =>
                      pathInRepo === skill.path ||
                      pathInRepo.startsWith(`${skill.path}/`),
                  ) || pack.license.files.includes(pathInRepo);
                if (relevant && !warned.has(pack)) {
                  warned.add(pack);
                  options.onSkippedLinks?.(pack);
                }
              }
              return false;
            }
            if (!["File", "OldFile", "Directory"].includes(entry.type))
              return false;
            return (
              licenses.includes(pathInRepo) ||
              skills.some(
                (path) =>
                  pathInRepo === path || pathInRepo.startsWith(`${path}/`),
              )
            );
          } catch (error) {
            unsafe = error;
            stop.abort(error);
            return false;
          }
        },
      });
      try {
        await extraction;
        if (unsafe) throw unsafe;
      } catch (cause) {
        if (unsafe) throw unsafe;
        if (signal.aborted || cause instanceof TypeError)
          throw new RetryError(
            new CoreError(
              "NETWORK_STREAM",
              { reason: rawReason(cause) },
              { cause },
            ),
          );
        throw cause;
      }
      for (const path of skills) {
        if (
          !(
            await stat(join(directory, path, "SKILL.md")).catch(() => null)
          )?.isFile()
        )
          throw new CoreError("UPSTREAM_LAYOUT_CHANGED", {
            repo: pack.repo,
            path,
          });
      }
      for (const path of licenses) {
        if (!(await stat(join(directory, path)).catch(() => null))?.isFile())
          throw new CoreError("UPSTREAM_LAYOUT_CHANGED", {
            repo: pack.repo,
            path,
          });
      }
      return;
    } catch (cause) {
      options.signal?.throwIfAborted();
      if (!(cause instanceof RetryError) || attempt === 2) {
        const failure = cause instanceof RetryError ? cause.failure : cause;
        if (failure instanceof CoreError) throw failure;
        throw new CoreError(
          "DOWNLOAD_FAILED",
          { repo: pack.repo, reason: rawReason(failure) },
          { cause: failure },
        );
      }
      const delay = attempt === 0 ? 1000 : 3000;
      if (options.sleep) await options.sleep(delay);
      else await sleep(delay, undefined, { signal: options.signal });
    }
  }
}
