import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import config from "../tsup.config.js";

const pkg = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as { bin: Record<string, string>; engines: { node: string }; type: string };

describe("scaffold", () => {
  it("pins LF checkouts so Windows Git matches Prettier", () => {
    expect(
      readFileSync(
        new URL("../.gitattributes", import.meta.url),
        "utf8",
      ).trim(),
    ).toBe("* text=auto eol=lf");
  });
  it("publishes an ESM Node 22 CLI with a shebang", () => {
    expect(pkg.type).toBe("module");
    expect(pkg.engines.node).toBe(">=22");
    expect(pkg.bin["caecilia-engineering"]).toBe("dist/cli.js");
    expect(config).toMatchObject({
      entry: ["src/cli.ts"],
      format: ["esm"],
      banner: { js: "#!/usr/bin/env node" },
    });
  });
});
