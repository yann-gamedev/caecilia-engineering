import { readFile } from "node:fs/promises";
import { withDownloads } from "../src/core/download.js";
import { loadRegistry } from "../src/core/registry.js";
import { t } from "../src/i18n.js";
import type { InstallPlan } from "../src/types.js";

try {
  const registry = await loadRegistry();
  const { version } = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  ) as { version: string };
  const plan: InstallPlan = {
    lang: "en",
    cwd: process.cwd(),
    targets: [],
    items: registry.packs.map((pack) => ({
      pack,
      skills: pack.skills,
      autoAdded: [],
    })),
    force: false,
    dryRun: true,
    interactive: false,
  };
  // withDownloads verifies every selected SKILL.md and license file before callback.
  await withDownloads(
    plan,
    version,
    async () => {
      console.log(
        t("en", "registry.validated", {
          packs: registry.packs.length,
          skills: registry.packs.reduce(
            (sum, pack) => sum + pack.skills.length,
            0,
          ),
          licenses: registry.packs.reduce(
            (sum, pack) => sum + pack.license.files.length,
            0,
          ),
        }),
      );
    },
    {
      onDownloadStart: (pack) =>
        console.log(
          t("en", "download.start", { repo: pack.repo, ref: pack.ref }),
        ),
      onDownloadDone: (pack) =>
        console.log(t("en", "download.done", { repo: pack.repo })),
      onSkippedLinks: (pack) =>
        console.warn(t("en", "warning.links", { pack: pack.name })),
    },
  );
} catch (error) {
  console.error(
    t("en", "error.runtime", {
      reason: error instanceof Error ? error.message : String(error),
    }),
  );
  process.exitCode = 1;
}
