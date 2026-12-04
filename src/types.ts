export type Lang = "en" | "id";
export type Localized = Record<Lang, string>;

export interface Registry {
  registryVersion: 1;
  updatedAt: string;
  packs: Pack[];
}

export interface Pack {
  id: string;
  name: string;
  repo: string;
  ref: string;
  license: { spdx: string; files: string[]; attribution?: string };
  selectable: boolean;
  description: Localized;
  notes?: Record<Lang, string[]>;
  skills: SkillEntry[];
  presets?: Preset[];
}

export interface SkillEntry {
  name: string;
  path: string;
  requires?: string[];
  recommends?: string[];
}

export interface Preset {
  id: "full" | "core" | "quality";
  label: Localized;
  skills: "*" | string[];
}

export interface PlanItem {
  pack: Pack;
  skills: SkillEntry[];
  autoAdded: string[];
  presetId?: string;
}

export type TargetDir = ".agents/skills" | ".claude/skills";

export interface InstallPlan {
  lang: Lang;
  cwd: string;
  targets: TargetDir[];
  items: PlanItem[];
  force: boolean;
  dryRun: boolean;
  interactive: boolean;
}

export interface Lockfile {
  lockfileVersion: 1;
  tool: { name: "caecilia-engineering"; version: string };
  packs: Record<string, LockedPack>;
}

export interface LockedPack {
  repo: string;
  ref: string;
  license: string;
  installedAt: string;
  targets: TargetDir[];
  skills: string[];
  preset?: string;
}
