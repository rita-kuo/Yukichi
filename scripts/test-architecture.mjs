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

function section(markdown, heading) {
  const lines = markdown.split("\n");
  const start = lines.indexOf(heading);
  assert.notEqual(start, -1, `missing heading: ${heading}`);
  const level = heading.match(/^#+/)?.[0].length;
  const body = [];
  let inFence = false;
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith("```")) {
      inFence = !inFence;
      body.push(line);
      continue;
    }
    const nextLevel = line.match(/^(#+) /)?.[1].length;
    if (!inFence && nextLevel && nextLevel <= level) break;
    body.push(line);
  }
  return body.join("\n").trim();
}

function fenced(markdown, language) {
  const opening = `\`\`\`${language}\n`;
  const start = markdown.indexOf(opening);
  assert.notEqual(start, -1, `missing ${language || "plain"} fenced block`);
  const contentStart = start + opening.length;
  const end = markdown.indexOf("\n```", contentStart);
  assert.notEqual(end, -1, `unterminated ${language || "plain"} fenced block`);
  return markdown.slice(contentStart, end);
}

function paragraphs(markdown) {
  return markdown.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean);
}

function assertExactParagraph(markdown, expected, label) {
  assert.ok(paragraphs(markdown).includes(expected), `${label} is missing exact paragraph:\n${expected}`);
}

function assertExactLines(markdown, expected, label) {
  const actual = new Set(markdown.split("\n"));
  for (const line of expected) assert.ok(actual.has(line), `${label} is missing exact line: ${line}`);
}

function orderedItems(markdown) {
  return markdown.split("\n").flatMap((line) => {
    const match = line.match(/^\d+\. (.+)$/);
    return match ? [match[1]] : [];
  });
}

function frontmatter(markdown) {
  const match = markdown.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(match, "generated prompt must have parseable frontmatter");
  return Object.fromEntries(match[1].split("\n").flatMap((line) => {
    const parsed = line.match(/^([a-z_]+):\s*(.*)$/);
    return parsed ? [[parsed[1], parsed[2].replace(/^"|"$/g, "")]] : [];
  }));
}

function metadataFields(yaml) {
  const value = (key) => {
    const match = yaml.match(new RegExp(`^\\s*${key}:\\s*(.+)$`, "m"));
    assert.ok(match, `metadata is missing ${key}`);
    return match[1].replace(/^"|"$/g, "");
  };
  const implicitInvocation = value("allow_implicit_invocation");
  assert.ok(["true", "false"].includes(implicitInvocation), "metadata allow_implicit_invocation must be a boolean");
  return {
    display_name: value("display_name"),
    short_description: value("short_description"),
    default_prompt: value("default_prompt"),
    allow_implicit_invocation: implicitInvocation === "true",
  };
}

const canonical = {
  phase1: await read("src/shared/pm/phase-1.md"),
  quality: await read("src/shared/pm/quality-policy.md"),
  frontend: await read("src/shared/roles/dev-frontend.md"),
  backend: await read("src/shared/roles/dev-backend.md"),
  qa: await read("src/shared/roles/qa.md"),
  claudePm: await read("src/adapters/claude-code/pm-runtime.md"),
  claudeQa: await read("src/adapters/claude-code/qa-runtime.md"),
  codexPm: await read("src/adapters/codex/pm-runtime.md"),
  codexQa: await read("src/adapters/codex/qa-runtime.md"),
};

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
  claudeResearcher: await read("agents/researcher.md"),
  codexResearcher: await read("dist/codex/yukichi/skills/researcher/SKILL.md"),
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

assert.ok((await read("src/shared/pm/phase-3.md")).includes("Wait for the user's verdict unless a direct merge instruction for this task already supplies it. After the checks and acceptance report, proceed under that instruction without a second wait."), "early merge instruction supplies verdict");
const finalMerge = section(await read("src/shared/pm/phase-3.md"), "### Final task merge");
assertExactParagraph(finalMerge, "A direct, unambiguous user instruction to merge this task, including one given earlier in the current task, or an affirmative reply to an explicit merge question authorizes the final merge within its stated scope. Never infer consent from the spec, acceptance alone, examples, discussion, or silence. If authorization is absent, ask once. Respect refusal or revocation. Do not ask again when authorization already exists. Authorization never bypasses verification.", "final merge authorization");
assert.deepEqual(orderedItems(finalMerge), [
  "Fetch the latest target, normally `origin/main` or the configured alternative. Use the local target when there is no remote. Rebase the task branch onto it while preserving WU merges.",
  "Resolve clear conflicts preserving both intents. Stop and ask for a decision on ambiguous tradeoffs. Integration fixes re-enter implementation, independent review, and QA.",
  "Run the complete ordered full suite with fresh evidence on the resulting HEAD.",
  "Immediately before merging, check the target and tested HEAD. If either changed, repeat the necessary integration and verification steps.",
  "Follow repository merge or PR rules, merge within the authorized scope, and verify and report the outcome.",
], "final merge ordered gates");
assertExactParagraph(finalMerge, "This final task merge is distinct from integrating WUs into the task branch and does not replace any WU integration, review, QA, or acceptance gate. It grants no implicit permission to force push, bypass protections, or deploy.", "final merge boundary");
for (const [name, prompt] of [["Claude", generated.claudePm], ["Codex", generated.codexPm]]) {
  assert.equal(section(prompt, "### Final task merge"), finalMerge, `${name} PM must embed the complete final merge policy`);
}

assert.ok(generated.claudeStartTask.includes("Invoke the Yukichi `pm` skill."), "Claude start-task must invoke PM");
assert.ok(generated.claudeStartTask.includes("$ARGUMENTS"), "Claude start-task must pass its task seed");

assert.ok(generated.claudePm.includes(canonical.claudePm.trim()), "Claude PM must embed its complete canonical adapter");
assert.ok(!generated.claudePm.includes("Codex orchestration"), "Claude PM leaked Codex adapter text");
assert.ok(generated.codexPm.includes(canonical.codexPm.trim()), "Codex PM must embed its complete canonical adapter");
assert.ok(!generated.codexPm.includes("Claude Code orchestration"), "Codex PM leaked Claude adapter text");
assert.ok(generated.claudeQa.includes(canonical.claudeQa.trim()), "Claude QA must embed its complete canonical adapter");
assert.ok(!generated.claudeQa.includes("Codex verification binding"), "Claude QA leaked Codex adapter text");
assert.ok(generated.codexQa.includes(canonical.codexQa.trim()), "Codex QA must embed its complete canonical adapter");
assert.ok(!generated.codexQa.includes("Claude Code verification binding"), "Codex QA leaked Claude adapter text");

const packageJson = await readJson("package.json");
// Verify the new role and its progressively loaded protocol survive both builds.
for (const prompt of [generated.claudeResearcher, generated.codexResearcher]) {
  assert.ok(prompt.includes((await read("src/shared/roles/researcher.md")).trim()), "researcher must embed its shared role");
}
for (const directory of ["skills/pm", "dist/codex/yukichi/skills/pm"]) {
  const pm = await read(`${directory}/SKILL.md`);
  const protocol = await read(`${directory}/research-protocol.md`);
  assert.ok(pm.includes("[Research coordination](research-protocol.md)"), "PM must link its packaged research protocol");
  assert.ok(protocol.includes((await read("src/shared/pm/research-protocol.md")).trim()), "research protocol must embed shared contract");
  assert.equal(protocol.match(fingerprintPattern)?.[1], fingerprints[0], "research protocol fingerprint must match its PM");
}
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
assert.deepEqual(claudeManifest, await readJson("src/targets/claude-code/plugin/.claude-plugin/plugin.json"), "Claude generated manifest must equal its canonical target manifest");
assert.deepEqual(codexManifest, await readJson("src/targets/codex/plugin/.codex-plugin/plugin.json"), "Codex generated manifest must equal its canonical target manifest");
assert.equal(codexManifest.skills, "./skills/");

for (const [target, expected] of [
  [".yukichi-generated.json", [
    ".claude-plugin/plugin.json",
    "agents/dev-backend.md",
    "agents/dev-frontend.md",
    "agents/qa.md",
    "agents/researcher.md",
    "commands/start-task.md",
    "skills/pm/SKILL.md",
    "skills/pm/research-protocol.md",
  ]],
  ["dist/codex/yukichi/.yukichi-generated.json", [
    ".codex-plugin/plugin.json",
    "skills/dev-backend/SKILL.md",
    "skills/dev-backend/agents/openai.yaml",
    "skills/dev-frontend/SKILL.md",
    "skills/dev-frontend/agents/openai.yaml",
    "skills/pm/SKILL.md",
    "skills/pm/agents/openai.yaml",
    "skills/pm/research-protocol.md",
    "skills/qa/SKILL.md",
    "skills/qa/agents/openai.yaml",
    "skills/researcher/SKILL.md",
    "skills/researcher/agents/openai.yaml",
  ]],
]) {
  const inventory = await readJson(target);
  assert.equal(inventory.version, 1, `${target} must use inventory schema version 1`);
  assert.deepEqual(inventory.generated, expected, `${target} must list every template-derived generated path deterministically`);
}

const configSection = section(canonical.phase1, "### Per-repository configuration");
const configSchema = JSON.parse(fenced(configSection, "json"));
assert.deepEqual(Object.keys(configSchema), [
  "schema_version",
  "repo_root",
  "working_directory",
  "framework",
  "package_manager",
  "test_runner",
  "commands",
  "environment",
], "config schema must contain every approved top-level key in canonical order");
assert.deepEqual(Object.keys(configSchema.commands), ["start", "full_suite"], "config commands must contain only start then full_suite");
assert.deepEqual(configSchema, {
  schema_version: 1,
  repo_root: "<absolute repository path>",
  working_directory: ".",
  framework: "<string>",
  package_manager: "<string>",
  test_runner: "<string>",
  commands: { start: null, full_suite: ["<non-empty command>"] },
  environment: {},
}, "config schema values must preserve the approved nullable and ordered-suite contract");
assertExactParagraph(
  configSection,
  "`repo_root` is an absolute path; `working_directory` is a repository-relative path; and `framework`, `package_manager`, and `test_runner` are non-empty strings. `commands` has exactly `start` and `full_suite`: `start` is either `null` when no start command applies or one non-empty command string, while `full_suite` is a non-empty array of non-empty command strings executed strictly in listed order. `environment` is an object recording required runtime prerequisites and notes. The only nullable value is `commands.start`; all other schema values must be present and non-null.",
  "config validation contract",
);

const identifySection = section(canonical.phase1, "### Identify work units");
assert.deepEqual(identifySection.split("\n").filter((line) => line.startsWith("- ")), [
  "- a type: `frontend`, `backend`, or `full-stack`;",
  "- one or more testable acceptance criteria (ACs), with an owner for every AC;",
  "- `Test commands (working directory: <repository-relative path>)` containing the exact commands to run in the stated directory;",
  "- `Files (expected scope)` as paths or glob patterns;",
  "- `Verification targets` naming the artifact, behavior, endpoint, UI, or effect to inspect;",
  "- deployment metadata;",
  "- an implementation plan;",
  "- UX notes for frontend and full-stack work;",
  "- edge cases;",
  "- manual test scenarios mapped to ACs;",
  "- `parallel-with` or `depends-on` relationships.",
], "every WU must receive the complete approved field group");

const specTemplate = fenced(section(canonical.phase1, "### Spec template"), "markdown");
assert.deepEqual(specTemplate.split("\n").filter((line) => line.startsWith("- ") || line.startsWith("  - ")), [
  "- Acceptance criteria",
  "  - AC-1 [owner: frontend|backend|integration]: <observable outcome>",
  "- Test commands (working directory: <repository-relative path>)",
  "  - `<exact command>`",
  "- Files (expected scope): <paths or globs>",
  "- Verification targets: <artifact or effect; for UI, numeric viewport widths and explicit state matrix>",
  "- Deployment: <none|preview|staging|production; target, command, live probe, rollback, authorization>",
  "- Implementation plan",
  "  - Files: <file and responsibility>",
  "  - Reuse ledger: `<symbol>` at <file:line> — use for <purpose>; do NOT reimplement",
  "  - Interfaces: `<signature>` — <consumer>",
  "  - Imitate: <file> — <idiom to follow>",
  "- UX notes",
  "- Edge cases",
  "- Manual test scenarios",
], "the generated-spec template must expose every WU field and AC owner exactly");

assertExactParagraph(
  identifySection,
  "For a UI WU, `Verification targets` must name concrete numeric viewport widths (for example, `375px` and `1440px`) and a finite, explicit state matrix to exercise. `representative`, `important`, and similarly unbounded labels are not sufficient.",
  "UI verification-target contract",
);
assertExactParagraph(
  section(canonical.frontend, "## Verification workflow"),
  "Before completion, use the WU's `Verification targets` to render every changed surface at every spec-pinned numeric viewport width and execute every state in the spec-pinned explicit state matrix. Record the exact viewport × state-matrix cells inspected with the completion report.",
  "frontend numeric viewport/state-matrix binding",
);
assertExactLines(section(canonical.qa, "## Workflow"), [
  "2. Execute every manual scenario in the spec and every `Verification target`; for a UI WU, render each changed surface at every spec-pinned numeric viewport width and execute every state in the spec-pinned explicit state matrix.",
  "4. Capture evidence: screenshot path and the exact viewport/state-matrix cell for UI verification, observed UI state, log snippet, network result, database or remote-state probe, or exact reproduction steps.",
], "QA numeric viewport/state-matrix binding");

const evidenceSection = section(canonical.quality, "### Evidence before trust");
assertExactParagraph(
  evidenceSection,
  "After every WU is merged, run every `commands.full_suite` entry from `docs/yukichi/config.json` in its listed order against the integrated task branch. Record each exact command, the commit tested, its observed exit code, and the time it was run. Acceptance may say `passed` only when every observed exit code is zero. Missing, skipped, stale-after-fix, or failed full-suite evidence blocks handoff.",
  "full-suite evidence freshness contract",
);
assertExactParagraph(
  evidenceSection,
  "An integration fix invalidates earlier full-suite evidence. It re-enters implementation, independent review, and QA before the complete ordered full suite runs again on the resulting integrated task branch.",
  "rerun-after-integration-fix contract",
);

const repairSection = section(canonical.quality, "### Fix-loop escalation");
assertExactParagraph(
  repairSection,
  "Keep Local execution retries separate from PM repair generations. A local execution retry is a role rerunning its own command for the same error: it gets one initial local attempt plus at most two retries. Record the error signature, failed approach, and evidence with each retry; do not reset this counter by changing hands or phase.",
  "local retry cap",
);
assertExactParagraph(
  repairSection,
  "PM repair generations are producer assignments, tracked independently for each WU, phase, AC, and root cause:",
  "repair-generation dimensions",
);
assert.deepEqual(orderedItems(repairSection), [
  "Generation 1 is the original producer.",
  "Generation 2 carries the failure trail at the same tier.",
  "Generation 3 carries the complete failure trail at the escalated platform tier.",
], "repair generations 1-3 must preserve their approved meanings");
assertExactParagraph(
  repairSection,
  "A fourth generation is forbidden without a user decision. Present the full trail and two materially different approaches to the user. Escalating without the failure trail wastes the escalation; three failed generations indicate a potentially wrong direction, not merely insufficient persistence.",
  "fourth-generation stop rule",
);

const reviewSection = section(canonical.quality, "### Review classification");
const blockerMatch = reviewSection.match(/The following are `BLOCKING`: (.+?)\. A `BLOCKING` finding/);
assert.ok(blockerMatch, "review contract must expose the complete BLOCKING class list");
assert.deepEqual(blockerMatch[1].split("; ").map((item) => item.replace(/^or /, "")), [
  "an AC violation",
  "a correctness or regression defect",
  "a security or data-loss risk",
  "failed or materially missing tests",
  "an expected-scope breach",
  "a reuse-ledger violation",
], "review BLOCKING classes must be complete and exact");
assertExactParagraph(
  reviewSection,
  "Style-only preferences and unrelated pre-existing issues are `NON_BLOCKING` unless they create one of the listed blocking risks. Record them without delaying the WU handoff.",
  "NON_BLOCKING review contract",
);

const gitSection = section(canonical.phase1, "### Git preflight");
const gitFieldsMatch = paragraphs(gitSection)[0].match(/record the (.+?)\. Confirm/);
assert.ok(gitFieldsMatch, "Git preflight must expose its recorded fields");
assert.deepEqual(gitFieldsMatch[1].replace(", and ", ", ").split(", "), [
  "repository root",
  "current `HEAD`",
  "selected base commit or branch",
  "dirty state",
  "existing task/WU branches and worktrees",
], "Git preflight must record all approved fields");
assertExactParagraph(
  gitSection,
  "Never discard unrelated changes. Do not guess through a branch/worktree collision or silently continue from the wrong commit: stop, report the recorded state, and ask for a decision when either occurs.",
  "Git preflight collision/wrong-base behavior",
);

const deploymentParagraph = paragraphs(identifySection).find((paragraph) => paragraph.startsWith("Set each WU's deployment metadata"));
assert.ok(deploymentParagraph, "deployment contract paragraph is missing");
assert.deepEqual([...deploymentParagraph.split(". ")[0].matchAll(/`([^`]+)`/g)].map((match) => match[1]), ["none", "preview", "staging", "production"], "deployment levels must be complete and exact");
assert.ok(deploymentParagraph.includes("Record the target, command, live probe, rollback, and authorization."), "deployment metadata must include every approved field");
assert.ok(deploymentParagraph.includes("An external deployment requires authorization for its exact target and command."), "external deployment authorization must bind exact target and command");
assert.ok(deploymentParagraph.includes("Production always requires just-in-time confirmation, even when prior authorization exists."), "production must require JIT confirmation");
assertExactLines(section(canonical.qa, "## Workflow"), ["6. QA verifies deployment evidence but never deploys."], "QA deployment boundary");

const integrationOwnership = "An `integration` AC must declare its frontend/backend split and one primary owner before implementation. The primary owner creates its `[WU-N: AC-N]` commit; the supporting role must not create a competing `[WU-N: AC-N]` commit.";
assertExactParagraph(section(canonical.frontend, "## Scope and coordination"), integrationOwnership, "frontend integration ownership");
assertExactParagraph(section(canonical.backend, "## Scope and coordination"), integrationOwnership, "backend integration ownership");

const codexSkills = [
  { skill: "researcher", display_name: "Yukichi Researcher", short_description: "Investigate feasibility and recommend evidenced options", default_prompt: "Use $yukichi:researcher to investigate the PM's scoped questions and return sourced recommendations.", allow_implicit_invocation: true },
  { skill: "pm", display_name: "Yukichi PM", short_description: "Spec, orchestrate, verify, and hand off development", default_prompt: "Use $yukichi:pm to start and deliver this development task with Yukichi.", allow_implicit_invocation: true },
  { skill: "dev-frontend", display_name: "Yukichi Frontend", short_description: "Implement polished frontend work units with TDD", default_prompt: "Use $yukichi:dev-frontend to implement the delegated Yukichi frontend WU.", allow_implicit_invocation: false },
  { skill: "dev-backend", display_name: "Yukichi Backend", short_description: "Implement contract-correct backend work units with TDD", default_prompt: "Use $yukichi:dev-backend to implement the delegated Yukichi backend WU.", allow_implicit_invocation: false },
  { skill: "qa", display_name: "Yukichi QA", short_description: "Verify running behavior with per-AC evidence", default_prompt: "Use $yukichi:qa to verify the delegated Yukichi WU against its scenarios.", allow_implicit_invocation: false },
];
const codexGeneratedBySkill = { pm: generated.codexPm, "dev-frontend": generated.codexFrontend, "dev-backend": generated.codexBackend, qa: generated.codexQa, researcher: generated.codexResearcher };
for (const expected of codexSkills) {
  assert.equal(frontmatter(codexGeneratedBySkill[expected.skill]).name, expected.skill, `${expected.skill} frontmatter must retain its leaf skill name`);
  const sourcePath = `src/targets/codex/plugin/skills/${expected.skill}/agents/openai.yaml`;
  const generatedPath = `dist/codex/yukichi/skills/${expected.skill}/agents/openai.yaml`;
  const sourceMetadata = await read(sourcePath);
  const generatedMetadata = await read(generatedPath);
  const expectedMetadata = `interface:\n  display_name: "${expected.display_name}"\n  short_description: "${expected.short_description}"\n  default_prompt: "${expected.default_prompt}"\npolicy:\n  allow_implicit_invocation: ${expected.allow_implicit_invocation}\n`;
  assert.equal(`${sourceMetadata.trimEnd()}\n`, expectedMetadata, `${sourcePath} must preserve the exact canonical metadata identity`);
  assert.equal(generatedMetadata, expectedMetadata, `${generatedPath} must equal its exact canonical metadata source`);
  assert.deepEqual(metadataFields(generatedMetadata), {
    display_name: expected.display_name,
    short_description: expected.short_description,
    default_prompt: expected.default_prompt,
    allow_implicit_invocation: expected.allow_implicit_invocation,
  }, `${expected.skill} metadata identity and namespaced default prompt must be exact`);
}

for (const [content, expectedName] of [
  [generated.claudeFrontend, "dev-frontend"],
  [generated.claudeBackend, "dev-backend"],
  [generated.claudeQa, "qa"],
]) {
  const fields = frontmatter(content);
  assert.deepEqual({ name: fields.name, model: fields.model, effort: fields.effort }, { name: expectedName, model: "sonnet", effort: "high" }, `${expectedName} Claude frontmatter must pin sonnet/high`);
}

assertExactParagraph(
  section(canonical.codexPm, "### Runtime tools"),
  "For reuse discovery, dispatch a read-only explorer with the WU goal, require `file:line` evidence, and pin `gpt-6.1-terra` at `medium`. For implementation and QA, explicitly tell each subagent to load the corresponding namespaced Yukichi role skill: `$yukichi:dev-frontend`, `$yukichi:dev-backend`, or `$yukichi:qa`; pin each to `gpt-6.1-terra` at `high` and do not rely on implicit role selection.",
  "Codex discovery/implementation/QA bindings",
);
assertExactLines(section(canonical.codexPm, "### Independent review and QA loop"), [
  "3. Dispatch a fresh producer-external, read-only reviewer against the staged WU diff and spec at `gpt-6.1-terra` / `high`. Require findings ordered by severity with file references. The reviewer must not edit.",
  "7. Dispatch a fresh subagent explicitly using `$yukichi:qa`. It must operate the running application with the available browser or computer-use capability and gather evidence.",
], "Codex reviewer and QA bindings");
assertExactParagraph(
  section(canonical.codexPm, "### Codex repair-tier binding"),
  "Use the shared repair-generation bookkeeping and failure trail. For Codex execution, generation 1 and generation 2 use `gpt-6.1-terra` / `high`; generation 3 uses `gpt-5.6-sol` / `xhigh`. Pass the selected model and reasoning effort explicitly with each repair dispatch so a worker cannot inherit a lower tier.",
  "Codex repair-generation bindings",
);
assertExactParagraph(
  section(canonical.codexPm, "### Codex capability availability"),
  "Before dispatch or verification, confirm the exact model, reasoning effort, namespaced role skill, reviewer mode, and required verification capability are available. If any is unavailable, record the missing binding in the evidence and do not claim the requested tier or a pass. A fallback is allowed only with an explicit visible record in the evidence naming the requested binding, the substitute, and the resulting verification limit.",
  "Codex missing-capability fallback",
);

assertExactParagraph(
  section(canonical.claudePm, "### Runtime tools"),
  "Use Claude Code's `Agent`, `Monitor`, and `SendMessage` capabilities. Dispatch implementation and QA agents in the background at `sonnet` / `high`. Prefer a fresh agent for review or QA fix loops so the prompt can carry the complete failure trail; resume an existing agent only when its accumulated context is materially more valuable.",
  "Claude implementation/QA bindings",
);
assertExactParagraph(
  section(canonical.claudePm, "### Runtime tools"),
  "Use an independent read-only `scout` agent for reuse discovery when available, pinned to `haiku` / `medium`; otherwise use `Explore` at the same tier. Require `file:line` evidence.",
  "Claude discovery binding",
);
assertExactLines(section(canonical.claudePm, "### Review and QA loop"), [
  "3. Invoke `/code-review high` on that staged WU diff, without fix or comment. Apply the shared review classification and reuse-ledger evidence gate.",
  "6. Dispatch the scoped plugin agent `yukichi:qa` at `sonnet` / `high` with the absolute spec and config paths. QA uses Claude Code's `/verify` capability and browser tools where required.",
], "Claude review and QA bindings");
assertExactParagraph(
  section(canonical.claudePm, "### Claude repair-tier binding"),
  "Use the shared repair-generation bookkeeping and carry its complete failure trail. Generation 1 and generation 2 dispatch the applicable scoped plugin agent at `sonnet` / `high`. Generation 3 uses a per-invocation model override to `opus` / `high`; this override takes precedence over agent frontmatter for that invocation.",
  "Claude repair-generation bindings",
);
assertExactParagraph(
  section(canonical.claudePm, "### Claude capability availability"),
  "Before dispatch or verification, confirm the exact model, effort, scoped plugin agent, review command, and required verification capability are available. If any is unavailable, record the missing binding in the evidence and do not claim the requested tier or a pass. Environment policy may substitute a per-invocation model override only with an explicit visible record in the evidence naming the requested binding, the substitute, and the resulting verification limit; it must never be silently represented as the requested tier.",
  "Claude missing-capability fallback",
);
assertExactParagraph(
  canonical.claudeQa,
  "Invoke `/verify` through the available Skill capability. Load browser-driving tools when a scenario requires UI interaction. If browser tools are unavailable or the flow cannot be operated from the environment, report `[⚠] not verified` rather than inferring a pass.",
  "Claude /verify binding",
);

const claudeReload = section(canonical.claudePm, "### Reload after editing Yukichi during an in-flight task");
assertExactParagraph(
  claudeReload,
  "For a Yukichi prompt update, edit the canonical source, build both targets, and run validation. Only after those steps succeed, invoke `/reload-plugins`. The reload updates instructions for subsequent work; running agents retain their original instructions and must be stopped and redispatched if the changed rule materially affects their work.",
  "Claude build/validate/reload/running-agent boundary",
);
const codexReload = section(canonical.codexPm, "### Reload after editing Yukichi during an in-flight task");
assert.deepEqual(orderedItems(codexReload), [
  "Pause new WU dispatches. Let the user identify the local Yukichi source checkout if it is not already an accessible workspace root.",
  "Edit the canonical source, build both targets, and run validation.",
  "Read the newly generated Codex PM skill and every changed role skill directly from that source checkout.",
  "Compare the generated fingerprint with the fingerprint recorded when this task loaded Yukichi.",
  "Summarize the changed rule in Traditional Chinese and state `Yukichi reloaded: <old> → <new>`.",
  "Apply the new rule on subsequent turns. Already-running subagents retain their original prompt; stop and redispatch any worker materially affected by the change.",
  "Cache-bust and reinstall the local Codex plugin so future tasks discover the new version.",
], "Codex prompt-reread and fingerprint steps must be exact");
assertExactParagraph(
  codexReload,
  "This same-task prompt reread updates prompt instructions in the current task after the fingerprint comparison; it does not hot-reload the host's tool surface. For metadata or structural changes (skills, MCP servers, hooks, permissions, manifests, or tool dependencies), use the cache-bust/reinstall/new-task boundary: finish build and validation, reinstall the cache-busted plugin, then verify in a new task. Already-running subagents retain their original instructions.",
  "Codex cache-bust/reinstall/new-task boundary",
);

const readme = await read("README.md");
assertExactLines(section(readme, "## Architecture"), [
  "src/shared/                 platform-neutral behavior contracts",
  "src/adapters/claude-code/   Claude Code runtime bindings",
  "src/adapters/codex/         Codex runtime bindings",
], "README shared-core/adapter boundary");
assert.deepEqual(orderedItems(section(readme, "## Reload Yukichi in Claude Code")), [
  "Edit the canonical files under `src/shared/`, `src/adapters/`, or `src/targets/`.",
  "Run `node scripts/build-variants.mjs` to build both the Claude Code and Codex targets.",
  "Run `node scripts/build-variants.mjs --check`, `node scripts/test-build-variants.mjs`, `node scripts/test-architecture.mjs`, and `claude plugin validate .`.",
  "Only after the build and validation commands succeed, invoke `/reload-plugins`.",
  "Use the reloaded instructions for subsequent work. Already-running agents retain their original instructions; stop and redispatch any agent materially affected by the change.",
], "README Claude build/validate then reload procedure");
assertExactParagraph(
  section(readme, "## Reload Yukichi in Claude Code"),
  "`/reload-plugins` is an explicit reload after a successful build and validation. It is not automatic hot reload and does not replace instructions already loaded by running agents.",
  "README Claude no-automatic-hot-reload boundary",
);
const readmeCodexReload = section(readme, "## Update Yukichi while developing another repository in Codex");
assertExactLines(readmeCodexReload, [
  "4. In the same Codex task, read the newly generated Codex PM skill and every changed role skill directly from `dist/codex/yukichi/`.",
  "5. Compare fingerprints and report `Yukichi reloaded: <old> → <new>`.",
  "7. Cache-bust and reinstall the local Codex plugin so future tasks discover the update. Start a new task to verify structural changes.",
], "README Codex prompt-reread/reinstall/new-task procedure");
assertExactParagraph(
  readmeCodexReload,
  "This same-task reload works for prompt-only behavior because the task explicitly reads the new generated instructions. It is not a host-level hot reload. Changes to skill inventory, manifests, MCP servers, hooks, permissions, or tool dependencies require reinstalling and starting a new task.",
  "README Codex prompt-only versus structural boundary",
);
assertExactParagraph(
  readmeCodexReload,
  "For an existing local Codex marketplace installation, use the built-in `$plugin-creator` update flow: stage the generated plugin at the marketplace's configured local source, apply its cachebuster helper, reinstall `yukichi@<marketplace>`, and use a new task to verify structural changes. Codex role dispatches use namespaced skill references: `$yukichi:dev-frontend`, `$yukichi:dev-backend`, and `$yukichi:qa`.",
  "README Codex cachebuster and namespaced skills",
);

process.stdout.write(`Architecture tests passed (${fingerprints[0]}).\n`);
