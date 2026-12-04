import { relative } from "node:path";
import pc from "picocolors";
import type { InstallAction } from "../core/install.js";
import { t } from "../i18n.js";
import type { InstallPlan, Lang, Lockfile, Registry } from "../types.js";

export function summary(plan: InstallPlan): string {
  const { lang } = plan;
  const lines = [
    `${t(lang, "summary.target")}    ${plan.targets.map((target) => pc.cyan(`${target}/`)).join(", ")}`,
    "",
  ];
  for (const item of plan.items) {
    const count = new Set(item.skills.map((skill) => skill.name)).size;
    const preset = item.pack.presets?.find(
      (preset) => preset.id === item.presetId,
    );
    lines.push(
      `${item.pack.name}   ${t(lang, count === 1 ? "summary.skill" : "summary.skills", { n: count })}${preset ? `  (${preset.label[lang]})` : ""}`,
    );
    const added = item.pack.skills
      .filter((skill) => item.autoAdded.includes(skill.name))
      .map((skill) => skill.name);
    if (added.length)
      lines.push(
        pc.dim(
          `  + ${t(lang, "summary.autoAdded", { list: added.join(", ") })}`,
        ),
      );
    for (const text of item.pack.notes?.[lang] ?? [])
      lines.push(pc.yellow(`  ! ${text}`));
  }
  lines.push(
    "",
    t(lang, "summary.total", {
      skills: new Set(
        plan.items.flatMap((item) => item.skills.map((skill) => skill.name)),
      ).size,
      packs: new Set(plan.items.map((item) => item.pack.id)).size,
    }),
  );
  return lines.join("\n");
}

export function notes(plan: InstallPlan): string {
  return plan.items
    .flatMap(({ pack }) =>
      (pack.notes?.[plan.lang] ?? []).map((text) =>
        pc.yellow(`• ${pack.name}: ${text}`),
      ),
    )
    .join("\n");
}

export function list(
  registry: Registry,
  lockfile: Lockfile | undefined,
  lang: Lang,
): string {
  const width = Math.max(0, ...registry.packs.map((pack) => pack.name.length));
  const lines = [pc.cyan(t(lang, "list.title")), ""];
  for (const pack of registry.packs) {
    const installed = lockfile?.packs[pack.id];
    const status = installed
      ? `${pc.green(t(lang, "list.installed"))}  ${installed.targets.map((target) => pc.cyan(target)).join(", ")}  ${installed.ref.slice(0, 7)}  (${t(lang, "list.count", { installed: new Set(installed.skills).size, total: new Set(pack.skills.map((skill) => skill.name)).size })})`
      : t(lang, "list.notInstalled");
    lines.push(
      `  ${pack.name.padEnd(width)}  ${status}`,
      pc.dim(`    ${pack.description[lang]}`),
    );
  }
  return lines.join("\n");
}

export function done(plan: InstallPlan, actions: InstallAction[]): string {
  const written = actions.filter((action) => action.action !== "skip");
  return pc.green(
    t(plan.lang, "done.installed", {
      n: new Set(written.map((action) => action.skill.name)).size,
      targets: plan.targets.map((target) => pc.cyan(`${target}/`)).join(", "),
    }),
  );
}

export function dryRunAction(
  lang: Lang,
  action: InstallAction,
  cwd: string,
): string {
  const text = t(lang, `dryRun.${action.action}`, {
    path: pc.cyan(relative(cwd, action.destination).replaceAll("\\", "/")),
  });
  return action.action === "skip" ? pc.yellow(text) : text;
}
