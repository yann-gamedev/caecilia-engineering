// Child-process fault injection only; production CLI has no test switches.
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { join, sep } from "node:path";
import process from "node:process";

const root = process.env.CAECILIA_TEST_ROOT;
const mode = process.env.CAECILIA_TEST_MODE;
const cp = fs.cp;
const rm = fs.rm;
let copies = 0;
fs.cp = async (source, destination, options) => {
  if (destination.startsWith(join(root, "project") + sep)) {
    copies++;
    if (copies === 1 && ["first", "second"].includes(mode))
      process.emit("SIGINT");
    if (copies === 2 && mode === "second") {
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
syncBuiltinESMExports();
globalThis.fetch = async () =>
  new globalThis.Response(await fs.readFile(join(root, "fixture.tgz")));
