import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const root = new URL("../", import.meta.url);
const files = {
  humanTouch: "skills/executive-assistant/human-touch/SKILL.md",
  humanTouchPatterns: "skills/executive-assistant/human-touch/references/patterns.md",
  humanTouchProvenance: "skills/executive-assistant/human-touch/references/provenance.md",
  refract: "skills/executive-assistant/refract/SKILL.md",
  refractThinking: "skills/executive-assistant/refract/references/thinking-patterns.md",
  refractCalibration: "skills/executive-assistant/refract/references/distribution-calibration.md",
  refractFoundations: "skills/executive-assistant/refract/references/research-foundations.md",
};
const businessRoot = "skills/executive-assistant/business";
files.businessClientflow = `${businessRoot}/clientflow/SKILL.md`;
files.businessCrowdflow = `${businessRoot}/crowdflow/SKILL.md`;
files.businessCrowdflowReadme = `${businessRoot}/crowdflow/upstream/README.md`;
files.businessLaunchKillTest = `${businessRoot}/launch-kill-test/SKILL.md`;
files.businessNoahKagan = `${businessRoot}/noah-kagan/SKILL.md`;
for (const [prefix, folder] of [["businessLaunch", "launch-kill-test"], ["businessNoah", "noah-kagan"]]) {
  const directory = `${businessRoot}/${folder}/references`;
  for (const name of readdirSync(new URL(directory, root)).filter(name => name.endsWith(".md")).sort()) {
    files[`${prefix}/${name.replace(/\.md$/, "")}`] = `${directory}/${name}`;
  }
}
// Verify every preserved upstream file, including scripts and licenses, without executing it.
const sourceManifest = JSON.parse(readFileSync(new URL(`${businessRoot}/sources.json`, root), "utf8"));
for (const { path, sha256 } of sourceManifest.files) {
  const actual = createHash("sha256").update(readFileSync(new URL(path, root))).digest("hex");
  if (actual !== sha256) throw new Error(`Original Business skill source changed: ${path}`);
}
const documents = Object.fromEntries(Object.entries(files).map(([key, path]) => {
  const markdown = readFileSync(new URL(path, root), "utf8");
  return [key, { path, sha256: createHash("sha256").update(markdown).digest("hex"), markdown }];
}));
const output = `// Generated from the versioned skill Markdown. Do not edit by hand.\n// Regenerate: pnpm skills:build; verify: pnpm skills:check\nimport "server-only";\n\nexport const ASSISTANT_SKILL_DOCUMENTS = ${JSON.stringify(documents, null, 2)} as const;\n`;
const target = new URL("lib/executive-assistant-skills.generated.ts", root);
if (process.argv.includes("--check")) {
  if (readFileSync(target, "utf8") !== output) {
    console.error("Assistant skill bundle is stale. Run pnpm skills:build.");
    process.exitCode = 1;
  } else console.log(`Assistant skill bundle matches all ${Object.keys(documents).length} source documents; ${sourceManifest.files.length} original Business files verified.`);
} else {
  writeFileSync(target, output);
  console.log("Built the server-side Executive Assistant skill bundle.");
}
