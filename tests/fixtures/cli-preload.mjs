// Child-process fault injection only; production CLI has no test switches.
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { join, sep } from "node:path";
import process from "node:process";

const root = process.env.CAECILIA_TEST_ROOT;
const mode = process.env.CAECILIA_TEST_MODE;
const cp = fs.cp;
const rm = fs.rm;
const writeFile = fs.writeFile;
let copies = 0;
fs.cp = async (source, destination, options) => {
  if (destination.startsWith(join(root, "project") + sep)) {
    copies++;
    if (["copy", "both"].includes(mode) && copies === 2)
      throw Object.assign(new Error("ENOSPC"), { code: "ENOSPC" });
    if (copies === 1 && ["first", "second", "cancel-lockfile"].includes(mode))
      process.emit("SIGINT");
    if (
      (copies === 2 && mode === "second") ||
      (copies === 1 && mode === "cancel-lockfile")
    ) {
      process.emit("SIGINT");
      process.emit("SIGINT"); // Further signals must not bypass cleanup.
    }
  }
  return cp(source, destination, options);
};
fs.rm = async (path, options) => {
  if (
    mode === "remove" &&
    path === join(root, "project/.agents/skills/grill-me")
  ) {
    await rm(join(path, "SKILL.md"));
    throw Object.assign(new Error("EPERM"), { code: "EPERM" });
  }
  if (
    mode === "cleanup" &&
    copies > 0 &&
    String(path).startsWith(join(root, "tmp") + sep)
  )
    process.emit("SIGINT");
  return rm(path, options);
};
fs.writeFile = async (path, ...args) => {
  if (
    ["lockfile", "both", "cancel-lockfile"].includes(mode) &&
    String(path).startsWith(join(root, "project/.agents/.caecilia-"))
  ) {
    process.stdout.write("LOCKFILE_ATTEMPT\n");
    throw Object.assign(new Error("EACCES"), { code: "EACCES" });
  }
  return writeFile(path, ...args);
};
syncBuiltinESMExports();
globalThis.fetch = async (_url, options) => {
  if (mode === "not-found")
    return new globalThis.Response(null, { status: 404 });
  if (mode === "download") {
    // Ready only once fetch owns an abort listener; PTY test sends Ctrl+C here.
    return new Promise((_resolve, reject) => {
      options.signal.addEventListener(
        "abort",
        () => reject(options.signal.reason),
        { once: true },
      );
      process.stdout.write("FETCH_READY\n");
      const timer = globalThis.setInterval(() => {}, 1000);
      options.signal.addEventListener(
        "abort",
        () => globalThis.clearInterval(timer),
        { once: true },
      );
    });
  }
  return new globalThis.Response(await fs.readFile(join(root, "fixture.tgz")));
};
