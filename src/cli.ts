import { readFileSync } from "node:fs";
import { argumentLang, parseArgs } from "./args.js";
import { installCommand } from "./commands/install.js";
import { listCommand } from "./commands/list.js";
import { loadRegistry } from "./core/registry.js";
import { CancelError, CoreUsageError, UsageError } from "./errors.js";
import { detectLocale, t } from "./i18n.js";
import { renderError } from "./ui/errors.js";
import * as ui from "./ui/prompts.js";

const { version } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as { version: string };
const argv = process.argv.slice(2);
let lang = argumentLang(argv, detectLocale());
const controller = new AbortController();
const commit = { projectMutated: false, written: [] as string[], signals: 0 };
// Sole SIGINT owner: abort before the commit boundary, defer after it.
const cancel = () => {
  if (!commit.projectMutated) return controller.abort(new CancelError());
  commit.signals++;
  if (commit.signals === 1) ui.warn(t(lang, "commit.finishing"));
  else if (commit.signals === 2)
    ui.warn(
      t(lang, "commit.forcedExit", {
        skills: `[${commit.written.join(", ")}]`,
      }),
    );
};
process.on("SIGINT", cancel);
try {
  const registry = await loadRegistry();
  const options = parseArgs(argv, registry, lang);
  lang = options.lang ?? lang;
  if (options.help) console.log(t(lang, "help.text"));
  else if (options.version) console.log(t(lang, "version.text", { version }));
  // Read-only commands remain pipeable; installation alone requires --yes without a TTY.
  else if (options.command === "list")
    console.log(await listCommand(options, registry));
  else if (!(process.stdin.isTTY && process.stdout.isTTY) && !options.yes) {
    console.error(t(lang, "error.noTty"));
    process.exitCode = 2;
  } else
    process.exitCode = await installCommand(
      options,
      registry,
      version,
      controller.signal,
      (selected) => {
        lang = selected;
      },
      commit,
    );
} catch (error) {
  if (error instanceof CancelError) {
    ui.cancel(t(lang, "cancel"));
    process.exitCode = 130;
  } else if (error instanceof UsageError) {
    console.error(
      error instanceof CoreUsageError
        ? renderError(lang, error)
        : error.message,
    );
    console.error(t(lang, "help.text"));
    process.exitCode = error.exitCode;
  } else {
    console.error(renderError(lang, error));
    process.exitCode = 1;
  }
} finally {
  process.off("SIGINT", cancel);
}
