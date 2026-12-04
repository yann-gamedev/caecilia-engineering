import { lstat } from "node:fs/promises";
import { isAbsolute, join, win32 } from "node:path";
import { RuntimeError } from "../errors.js";

export function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}

export function relativePath(path: string): string {
  const normalized = path.replaceAll("\\", "/");
  const parts = normalized.replace(/\/$/, "").split("/");
  if (
    !path ||
    isAbsolute(normalized) ||
    win32.isAbsolute(path) ||
    parts.some(
      (part) =>
        !part ||
        part === "." ||
        part === ".." ||
        [...part].some((char) => char.charCodeAt(0) < 32) ||
        /[<>:"|?*]/.test(part) ||
        /[. ]$/.test(part) ||
        /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part),
    )
  ) {
    throw new RuntimeError(`Unsafe relative path: ${path}`);
  }
  return parts.join("/");
}

// Reject existing links/junctions, including the root; never follow them on writes.
export async function safePath(root: string, path: string): Promise<string> {
  const parts = relativePath(path).split("/");
  let current = root;
  for (let index = 0; index <= parts.length; index++) {
    try {
      const stat = await lstat(current);
      if (
        stat.isSymbolicLink() ||
        (index < parts.length && !stat.isDirectory())
      )
        throw new RuntimeError(`Unsafe destination: ${current}`);
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
    if (index < parts.length) current = join(current, parts[index]!);
  }
  return current;
}
