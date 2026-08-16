import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function normalize(text) {
  return text.replace(/\r\n/g, "\n");
}

const read = async (relative) => normalize(await fs.readFile(path.join(repoRoot, relative), "utf8"));
const readJson = async (relative) => JSON.parse(await read(relative));

const generated = {
  claudePm: await read("skills/pm/SKILL.md"),
  claudeFrontend: await read("agents/dev-frontend.md"),
  claudeBackend: await read("agents/dev-backend.md"),
  claudeQa: await read("agents/qa.md"),
  claudeStartTask: await read("commands/start-task.md"),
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

for (const [outputName, sharedPath] of [
  ["claudeFrontend", "src/shared/roles/dev-frontend.md"],
  ["claudeBackend", "src/shared/roles/dev-backend.md"],
  ["claudeQa", "src/shared/roles/qa.md"],
  ["codexFrontend", "src/shared/roles/dev-frontend.md"],
  ["codexBackend", "src/shared/roles/dev-backend.md"],
  ["codexQa", "src/shared/roles/qa.md"],
]) {
  const sharedText = (await read(sharedPath)).trim();
  assert.ok(generated[outputName].includes(sharedText), `${outputName} must embed ${sharedPath}`);
  assert.ok(generated[outputName].includes("## `[STUCK]` output"), `${outputName} must embed the shared STUCK protocol`);
}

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

assert.ok(generated.claudeStartTask.includes("Invoke the Yukichi `pm` skill."), "Claude start-task must invoke PM");
assert.ok(generated.claudeStartTask.includes("$ARGUMENTS"), "Claude start-task must pass its task seed");

assert.ok(generated.claudePm.includes("Claude Code orchestration"), "Claude PM adapter is missing");
assert.ok(!generated.claudePm.includes("Codex orchestration"), "Claude PM leaked Codex adapter text");
assert.ok(generated.codexPm.includes("Codex orchestration"), "Codex PM adapter is missing");
assert.ok(!generated.codexPm.includes("Claude Code orchestration"), "Codex PM leaked Claude adapter text");
assert.ok(generated.claudeQa.includes("Claude Code verification binding"), "Claude QA adapter is missing");
assert.ok(!generated.claudeQa.includes("Codex verification binding"), "Claude QA leaked Codex adapter text");
assert.ok(generated.codexQa.includes("Codex verification binding"), "Codex QA adapter is missing");
assert.ok(!generated.codexQa.includes("Claude Code verification binding"), "Codex QA leaked Claude adapter text");
assert.ok(generated.codexPm.includes("Reload after editing Yukichi during an in-flight task"), "Codex same-task reload protocol is missing");

const packageJson = await readJson("package.json");
const claudeManifest = await readJson(".claude-plugin/plugin.json");
const codexManifest = await readJson("dist/codex/yukichi/.codex-plugin/plugin.json");
assert.equal(
  packageJson.scripts.test,
  "node scripts/build-variants.mjs --check && node scripts/test-build-variants.mjs && node scripts/test-architecture.mjs",
  "the package test sequence must validate generated inventories before architecture",
);
for (const [name, manifest] of [["Claude", claudeManifest], ["Codex", codexManifest]]) {
  assert.equal(manifest.name, "yukichi", `${name} manifest name must identify Yukichi`);
  assert.equal(manifest.version, packageJson.version, `${name} manifest version must match package identity`);
}
assert.equal(codexManifest.skills, "./skills/");

for (const [target, expected] of [
  [".yukichi-generated.json", [
    ".claude-plugin/plugin.json",
    "agents/dev-backend.md",
    "agents/dev-frontend.md",
    "agents/qa.md",
    "commands/start-task.md",
    "skills/pm/SKILL.md",
  ]],
  ["dist/codex/yukichi/.yukichi-generated.json", [
    ".codex-plugin/plugin.json",
    "skills/dev-backend/SKILL.md",
    "skills/dev-backend/agents/openai.yaml",
    "skills/dev-frontend/SKILL.md",
    "skills/dev-frontend/agents/openai.yaml",
    "skills/pm/SKILL.md",
    "skills/pm/agents/openai.yaml",
    "skills/qa/SKILL.md",
    "skills/qa/agents/openai.yaml",
  ]],
]) {
  const inventory = await readJson(target);
  assert.equal(inventory.version, 1, `${target} must use inventory schema version 1`);
  assert.deepEqual(inventory.generated, expected, `${target} must list every template-derived generated path deterministically`);
}

for (const [metadataPath, skill] of [
  ["dist/codex/yukichi/skills/pm/agents/openai.yaml", "pm"],
  ["dist/codex/yukichi/skills/dev-frontend/agents/openai.yaml", "dev-frontend"],
  ["dist/codex/yukichi/skills/dev-backend/agents/openai.yaml", "dev-backend"],
  ["dist/codex/yukichi/skills/qa/agents/openai.yaml", "qa"],
]) {
  const metadata = await read(metadataPath);
  assert.ok(metadata.includes("display_name: \"Yukichi"), `${metadataPath} must identify the Yukichi skill`);
  assert.ok(metadata.includes(`$yukichi:${skill}`), `${metadataPath} must use the Codex namespaced skill name`);
}

for (const invariant of [
  '"schema_version": 1',
  'commands` has exactly `start` and `full_suite`',
  "every observed exit code is zero",
  "one initial local attempt plus at most two retries",
  "A fourth generation is forbidden without a user decision",
  "platform-neutral label `BLOCKING` or `NON_BLOCKING`",
  "current `HEAD`, selected base commit or branch, dirty state",
  "Production always requires just-in-time confirmation",
]) {
  assert.ok(generated.claudePm.includes(invariant), `Claude PM is missing exact WU-1 invariant: ${invariant}`);
  assert.ok(generated.codexPm.includes(invariant), `Codex PM is missing exact WU-1 invariant: ${invariant}`);
}

for (const outputName of ["claudeFrontend", "claudeBackend", "codexFrontend", "codexBackend"]) {
  assert.ok(generated[outputName].includes("one primary owner"), `${outputName} is missing exact WU-1 AC ownership binding`);
  assert.ok(generated[outputName].includes("[WU-N: AC-N]"), `${outputName} is missing exact WU-1 AC commit binding`);
}

for (const invariant of [
  "`gpt-5.6-terra` at `medium`",
  "`gpt-5.6-terra` at `high`",
  "`gpt-5.6-terra` / `high`",
  "`gpt-5.6-sol` / `xhigh`",
  "A fallback is allowed only with an explicit visible record",
  "$yukichi:dev-frontend",
  "$yukichi:dev-backend",
  "$yukichi:qa",
  "Already-running subagents retain their original instructions",
]) assert.ok(generated.codexPm.includes(invariant), `Codex PM is missing exact WU-2 binding: ${invariant}`);

for (const invariant of [
  "`haiku` / `medium`",
  "`sonnet` / `high`",
  "/code-review high",
  "`opus` / `high`",
  "/reload-plugins",
  "running agents retain their original instructions",
]) assert.ok(generated.claudePm.includes(invariant), `Claude PM is missing exact WU-2 binding: ${invariant}`);

const readme = await read("README.md");
for (const requiredDocumentation of [
  "test-build-variants.mjs",
  "generated inventories",
  "$yukichi:dev-frontend",
  "Cache-bust and reinstall",
]) {
  assert.ok(readme.includes(requiredDocumentation), `README must document ${requiredDocumentation}`);
}

process.stdout.write(`Architecture tests passed (${fingerprints[0]}).\n`);
