# STRUCTURE — folder layout

Target layout of the repository. Files marked ✅ already exist; everything else is created during implementation.

```
caecilia-engineering/
├── AGENTS.md                      ✅ rules for coding agents (read first)
├── CLAUDE.md                      ✅ points Claude Code to AGENTS.md
├── README.md                         user docs (EN), with a short ID section
├── LICENSE                           MIT, for this tool's own code
├── THIRD_PARTY_NOTICES.md            one section per pack: repo, ref, license, link
├── package.json
├── tsconfig.json
├── tsup.config.ts                    entry src/cli.ts → dist/cli.js, ESM, shebang banner
├── vitest.config.ts
├── eslint.config.js
├── .prettierrc
├── .gitignore                        node_modules, dist, coverage
├── registry.json                  ✅ curated packs, pinned commits (source of truth)
│
├── docs/
│   ├── PRD.md                     ✅ what and why
│   ├── DESIGN.md                  ✅ CLI flow, screens, string table
│   ├── SPEC.md                    ✅ technical contract
│   └── STRUCTURE.md               ✅ this file
│
├── schema/
│   └── registry.schema.json          JSON Schema for registry.json
│
├── locales/
│   ├── en.json                       flat key → string, keys from DESIGN §4
│   └── id.json                       same keys, Bahasa Indonesia
│
├── src/
│   ├── cli.ts                        entry: args → command → exit code
│   ├── args.ts                       parseArgs wrapper + validation
│   ├── i18n.ts                       t(), locale detection
│   ├── types.ts                      Registry, Pack, SkillEntry, InstallPlan, Lockfile…
│   ├── errors.ts                     UsageError (exit 2), RuntimeError (exit 1), CancelError (130)
│   ├── commands/
│   │   ├── install.ts                orchestrates screens 1–7
│   │   └── list.ts
│   ├── core/                         no imports from ui/
│   │   ├── registry.ts
│   │   ├── resolve.ts
│   │   ├── download.ts
│   │   ├── assemble.ts
│   │   ├── install.ts
│   │   └── lockfile.ts
│   └── ui/
│       ├── prompts.ts                only file importing @clack/prompts
│       ├── errors.ts                 translates typed core errors once
│       └── format.ts
│
├── scripts/
│   └── validate-registry.ts          network check of every pinned path
│
├── tests/
│   ├── fixtures/
│   │   └── make-tarball.ts           builds fake upstream tarballs at test time
│   ├── registry.test.ts
│   ├── resolve.test.ts
│   ├── i18n.test.ts
│   ├── lockfile.test.ts
│   ├── args.test.ts
│   ├── download.test.ts
│   └── install.integration.test.ts
│
└── .github/
    └── workflows/
        └── ci.yml                    lint + test on push/PR; registry:validate when registry.json changes
```

## What the user's project looks like after install

```
my-project/
├── .agents/
│   ├── caecilia-engineering.lock.json
│   └── skills/                       (target: Universal)
│       ├── caveman/
│       │   ├── SKILL.md              upstream, unmodified
│       │   ├── LICENSE               copied from upstream repo root
│       │   └── NOTICE                Apache-2.0 packs only
│       ├── unslop/
│       │   ├── SKILL.md
│       │   ├── references/ scripts/ agents/
│       │   ├── LICENSE
│       │   └── ATTRIBUTION.md        CC-BY-4.0 packs only
│       └── …
└── .claude/
    └── skills/                       (target: Claude Code) same structure
```
