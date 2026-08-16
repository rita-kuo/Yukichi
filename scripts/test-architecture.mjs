import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function normalize(text) {
  return text.replace(/\r\n/g, "\n");
}

const read = async (relative) => normalize(await fs.readFile(path.join(repoRoot, relative), "utf8"));

const generated = {
  claudePm: await read("skills/pm/SKILL.md"),
  claudeFrontend: await read("agents/dev-frontend.md"),
  codexPm: await read("dist/codex/yukichi/skills/pm/SKILL.md"),
  codexFrontend: await read("dist/codex/yukichi/skills/dev-frontend/SKILL.md"),
  codexBackend: await read("dist/codex/yukichi/skills/dev-backend/SKILL.md"),
  codexQa: await read("dist/codex/yukichi/skills/qa/SKILL.md"),
};

for (const [name, content] of Object.entries(generated)) {
  assert.ok(content.startsWith("---\n"), `${name} must start with YAML frontmatter`);
  assert.ok(!content.includes("{{"), `${name} contains an unresolved template token`);
  assert.ok(content.split(/\r?\n/).length < 500, `${name} exceeds the 500-line skill budget`);
}

const fingerprintPattern = /Yukichi build: ([a-f0-9]{12})/;
const fingerprints = Object.values(generated).map((content) => content.match(fingerprintPattern)?.[1]);
assert.ok(fingerprints.every(Boolean), "every generated prompt must contain a build fingerprint");
assert.equal(new Set(fingerprints).size, 1, "generated prompts must share one build fingerprint");

const sharedFrontend = (await read("src/shared/roles/dev-frontend.md")).trim();
assert.ok(generated.claudeFrontend.includes(sharedFrontend), "Claude frontend output must embed shared role text");
assert.ok(generated.codexFrontend.includes(sharedFrontend), "Codex frontend output must embed shared role text");

for (const sharedPath of [
  "src/shared/pm/role.md",
  "src/shared/pm/phase-1.md",
  "src/shared/pm/quality-policy.md",
  "src/shared/pm/phase-3.md",
]) {
  const sharedText = (await read(sharedPath)).trim();
  assert.ok(generated.claudePm.includes(sharedText), `Claude PM must embed ${sharedPath}`);
  assert.ok(generated.codexPm.includes(sharedText), `Codex PM must embed ${sharedPath}`);
}

for (const [sharedPath, outputName] of [
  ["src/shared/roles/dev-backend.md", "codexBackend"],
  ["src/shared/roles/qa.md", "codexQa"],
]) {
  const sharedText = (await read(sharedPath)).trim();
  assert.ok(generated[outputName].includes(sharedText), `${outputName} must embed ${sharedPath}`);
}

assert.ok(generated.claudePm.includes("Claude Code orchestration"), "Claude PM adapter is missing");
assert.ok(!generated.claudePm.includes("Codex orchestration"), "Claude PM leaked Codex adapter text");
assert.ok(generated.codexPm.includes("Codex orchestration"), "Codex PM adapter is missing");
assert.ok(!generated.codexPm.includes("Claude Code orchestration"), "Codex PM leaked Claude adapter text");
assert.ok(
  generated.codexPm.includes("Reload after editing Yukichi during an in-flight task"),
  "Codex same-task reload protocol is missing",
);

const codexManifest = JSON.parse(await read("dist/codex/yukichi/.codex-plugin/plugin.json"));
assert.equal(codexManifest.name, "yukichi");
assert.equal(codexManifest.skills, "./skills/");

process.stdout.write(`Architecture tests passed (${fingerprints[0]}).\n`);
