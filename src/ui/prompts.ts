import { relative } from "node:path";
import * as clack from "@clack/prompts";
import pc from "picocolors";
import type { Conflict, ConflictChoice } from "../core/install.js";
import { CancelError } from "../errors.js";
import { t } from "../i18n.js";
import type { Lang, Pack, Registry } from "../types.js";

export async function language(initial: Lang): Promise<Lang> {
  const value = await clack.select<Lang>({
    message: t(initial, "lang.prompt"),
    initialValue: initial,
    options: [
      { value: "en", label: t(initial, "lang.en") },
      { value: "id", label: t(initial, "lang.id") },
    ],
  });
  if (clack.isCancel(value)) throw new CancelError();
  return value;
}

export async function target(
  lang: Lang,
): Promise<"agents" | "claude" | "both"> {
  const value = await clack.select<"agents" | "claude" | "both">({
    message: t(lang, "target.prompt"),
    initialValue: "agents",
    options: [
      {
        value: "agents",
        label: t(lang, "target.agents"),
        hint: t(lang, "target.agents.hint"),
      },
      {
        value: "claude",
        label: t(lang, "target.claude"),
        hint: t(lang, "target.claude.hint"),
      },
      { value: "both", label: t(lang, "target.both") },
    ],
  });
  if (clack.isCancel(value)) throw new CancelError();
  return value;
}

export async function packs(lang: Lang, registry: Registry): Promise<string[]> {
  // ponytail: clack has no localized multiselect validator; retry empty submissions.
  for (;;) {
    const value = await clack.multiselect<string>({
      message: t(lang, "packs.prompt"),
      required: false,
      options: registry.packs.map((pack) => ({
        value: pack.id,
        label: pack.name,
        hint: pack.description[lang],
      })),
    });
    if (clack.isCancel(value)) throw new CancelError();
    if (value.length) return value;
    warn(t(lang, "packs.required"));
  }
}

export async function superpowers(
  lang: Lang,
  pack: Pack,
): Promise<string | string[]> {
  const preset = await clack.select<string>({
    message: t(lang, "sp.prompt"),
    initialValue: "full",
    options: [
      ...(pack.presets ?? []).map((entry) => ({
        value: entry.id,
        label: entry.label[lang],
      })),
      { value: "custom", label: t(lang, "sp.custom") },
    ],
  });
  if (clack.isCancel(preset)) throw new CancelError();
  if (preset !== "custom") return preset;
  for (;;) {
    const value = await clack.multiselect<string>({
      message: t(lang, "sp.custom.prompt"),
      required: false,
      options: pack.skills.map((skill) => ({
        value: skill.name,
        label: skill.name,
        hint: t(lang, `sp.skill.${skill.name}`),
      })),
    });
    if (clack.isCancel(value)) throw new CancelError();
    if (value.length) return value;
    warn(t(lang, "sp.required"));
  }
}

export async function confirm(lang: Lang): Promise<boolean> {
  const value = await clack.select<boolean>({
    message: t(lang, "confirm.prompt"),
    initialValue: true,
    options: [
      { value: true, label: t(lang, "confirm.yes") },
      { value: false, label: t(lang, "confirm.no") },
    ],
  });
  if (clack.isCancel(value)) throw new CancelError();
  return value;
}

export async function conflict(
  lang: Lang,
  conflict: Conflict,
  cwd: string,
  installedRef?: string,
): Promise<ConflictChoice> {
  const value = await clack.select<ConflictChoice>({
    message: conflict.ours
      ? t(lang, "conflict.ours", {
          skill: conflict.skill.name,
          pack: conflict.pack.name,
          ref: (installedRef ?? conflict.pack.ref).slice(0, 7),
        })
      : t(lang, "conflict.exists", {
          path: pc.cyan(
            relative(cwd, conflict.destination).replaceAll("\\", "/"),
          ),
        }),
    initialValue: conflict.defaultChoice,
    options: [
      { value: "skip", label: t(lang, "conflict.skip") },
      { value: "overwrite", label: t(lang, "conflict.overwrite") },
      { value: "skipAll", label: t(lang, "conflict.skipAll") },
      { value: "overwriteAll", label: t(lang, "conflict.overwriteAll") },
    ],
  });
  if (clack.isCancel(value)) throw new CancelError();
  return value;
}

export function intro(lang: Lang, version: string): void {
  clack.intro(pc.cyan(t(lang, "intro.title", { version })));
  clack.log.message(pc.dim(t(lang, "intro.tagline")));
}

export function note(text: string, title?: string): void {
  clack.note(text, title === undefined ? undefined : pc.cyan(title));
}

export function outro(text: string): void {
  clack.outro(pc.green(text));
}

export function cancel(text: string): void {
  clack.cancel(text);
}

export function error(text: string): void {
  clack.log.error(pc.red(text));
}

export function warn(text: string): void {
  clack.log.warn(pc.yellow(text));
}

export function progress(
  lang: Lang,
  pack: Pack,
): { done(): void; fail(reason: string): void } {
  const start = t(lang, "download.start", {
    repo: pack.repo,
    ref: `${pack.ref.slice(0, 7)}…`,
  });
  if (!process.stdout.isTTY) {
    console.log(start);
    return {
      done: () => console.log(t(lang, "download.done", { repo: pack.repo })),
      fail: (reason) => console.error(reason),
    };
  }
  const spinner = clack.spinner();
  spinner.start(start);
  return {
    done() {
      spinner.stop(pc.green(t(lang, "download.done", { repo: pack.repo })));
    },
    fail(reason) {
      spinner.stop(pc.red(reason), 1);
    },
  };
}
