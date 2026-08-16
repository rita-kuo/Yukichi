import assert from "node:assert/strict";
import { lstat, mkdtemp, readFile, rm, writeFile, mkdir, unlink, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { renderVariants } from "./build-variants.mjs";

async function writeFixture(root, relative, content) {
  const output = path.join(root, relative);
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, content, "utf8");
}

async function createFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "yukichi-build-"));
  await writeFixture(root, "src/targets/claude-code/plugin/skills/example.md.tmpl", "Claude {{BUILD_FINGERPRINT}}\n");
  await writeFixture(root, "src/targets/codex/plugin/skills/example.md.tmpl", "Codex {{BUILD_FINGERPRINT}}\n");
  return root;
}

async function withFixture(run) {
  const root = await createFixture();
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function withOutsideDirectory(root, run) {
  const outside = await mkdtemp(path.join(os.tmpdir(), "yukichi-outside-"));
  try {
    await run(outside);
  } finally {
    await rm(outside, { recursive: true, force: true });
  }
}

async function makeJunction(target, link) {
  await symlink(target, link, "junction");
}

async function assertMissing(candidate, message) {
  await assert.rejects(lstat(candidate), (error) => error.code === "ENOENT", message);
}

await withFixture(async (root) => {
  const absentBeforeCheck = [
    path.join(root, "skills"),
    path.join(root, ".yukichi-generated.json"),
    path.join(root, "dist"),
    path.join(root, "dist", "codex"),
    path.join(root, "dist", "codex", "yukichi"),
    path.join(root, "dist", "codex", "yukichi", "skills"),
    path.join(root, "dist", "codex", "yukichi", ".yukichi-generated.json"),
  ];

  for (const candidate of absentBeforeCheck) await assertMissing(candidate, `fixture precondition failed: ${candidate} must be absent`);
  const result = await renderVariants({ repoRoot: root, checkOnly: true });
  for (const relative of [
    ".yukichi-generated.json",
    "skills/example.md",
    "dist/codex/yukichi/.yukichi-generated.json",
    "dist/codex/yukichi/skills/example.md",
  ]) {
    assert.ok(result.mismatches.includes(relative.split("/").join(path.sep)), `--check must report absent generated path: ${relative}`);
  }
  for (const candidate of absentBeforeCheck) await assertMissing(candidate, `--check must not create absent path: ${candidate}`);
});

await withFixture(async (root) => {
  const { targets } = await renderVariants({ repoRoot: root });

  for (const target of targets) {
    const inventoryPath = path.join(target.output, ".yukichi-generated.json");
    const inventory = JSON.parse(await readFile(inventoryPath, "utf8"));
    assert.deepEqual(inventory, {
      version: 1,
      target: target.name,
      generated: ["skills/example.md"],
    });
  }
});

await withFixture(async (root) => {
  await renderVariants({ repoRoot: root });
  const readme = path.join(root, "README.md");
  await writeFile(readme, "unrelated repository file\n", "utf8");
  await unlink(path.join(root, "src", "targets", "claude-code", "plugin", "skills", "example.md.tmpl"));
  await writeFile(
    path.join(root, ".yukichi-generated.json"),
    `${JSON.stringify({ version: 1, target: "claude-code", generated: ["README.md"] }, null, 2)}\n`,
    "utf8",
  );

  await assert.rejects(renderVariants({ repoRoot: root }), /not managed by claude-code/);
  assert.equal(await readFile(readme, "utf8"), "unrelated repository file\n", "a syntactically valid but unmanaged inventory path must not be deleted");
});

await withFixture(async (root) => {
  await renderVariants({ repoRoot: root });
  await writeFixture(root, "src/targets/claude-code/plugin/skills/second.md.tmpl", "second\n");
  await renderVariants({ repoRoot: root });
  const first = path.join(root, "skills", "example.md");
  const second = path.join(root, "skills", "second.md");
  const firstContents = await readFile(first, "utf8");
  await unlink(path.join(root, "src", "targets", "claude-code", "plugin", "skills", "example.md.tmpl"));
  await unlink(path.join(root, "src", "targets", "claude-code", "plugin", "skills", "second.md.tmpl"));
  await unlink(second);
  await mkdir(second);

  await assert.rejects(renderVariants({ repoRoot: root }), /Refusing to delete non-file/);
  assert.equal(await readFile(first, "utf8"), firstContents, "all retired paths must pass preflight before any deletion");
});

await withFixture(async (root) => {
  await withOutsideDirectory(root, async (outside) => {
    await makeJunction(outside, path.join(root, "dist"));
    await assert.rejects(renderVariants({ repoRoot: root }), /resolves outside/);
    await assert.rejects(readFile(path.join(outside, "codex", "yukichi", "skills", "example.md"), "utf8"), { code: "ENOENT" });
  });
});

await withFixture(async (root) => {
  await withOutsideDirectory(root, async (outside) => {
    await makeJunction(outside, path.join(root, "skills"));
    await assert.rejects(renderVariants({ repoRoot: root }), /outside/);
    await assert.rejects(readFile(path.join(outside, "example.md"), "utf8"), { code: "ENOENT" });
  });
});

await withFixture(async (root) => {
  await withOutsideDirectory(root, async (outside) => {
    const externalTemplateDirectory = path.join(outside, "templates");
    await mkdir(externalTemplateDirectory);
    await writeFile(path.join(externalTemplateDirectory, "external.md.tmpl"), "external\n", "utf8");
    await makeJunction(externalTemplateDirectory, path.join(root, "src", "targets", "claude-code", "plugin", "skills", "linked"));
    await assert.rejects(renderVariants({ repoRoot: root }), /symbolic link|outside src/);
  });
});

await withFixture(async (root) => {
  for (const platform of ["claude-code", "codex"]) {
    const templateRoot = path.join(root, "src", "targets", platform, "plugin", "skills", "paired");
    await writeFixture(templateRoot, "SKILL.md.tmpl", "role prompt\n");
    await writeFixture(templateRoot, "agents/openai.yaml", "namespaced metadata\n");
  }

  const { targets } = await renderVariants({ repoRoot: root });
  for (const target of targets) {
    assert.equal(await readFile(path.join(target.output, "skills", "paired", "SKILL.md"), "utf8"), "role prompt\n");
    assert.equal(await readFile(path.join(target.output, "skills", "paired", "agents", "openai.yaml"), "utf8"), "namespaced metadata\n");
  }
});

await withFixture(async (root) => {
  const { targets } = await renderVariants({ repoRoot: root });
  const output = path.join(targets[0].output, "skills", "example.md");

  await unlink(output);
  const missing = await renderVariants({ repoRoot: root, checkOnly: true });
  assert.ok(missing.mismatches.includes(path.relative(root, output)), "--check must report a missing generated output");

  await renderVariants({ repoRoot: root });
  await writeFile(output, "stale content\n", "utf8");
  const stale = await renderVariants({ repoRoot: root, checkOnly: true });
  assert.ok(stale.mismatches.includes(path.relative(root, output)), "--check must report changed generated content");
});

await withFixture(async (root) => {
  const { targets } = await renderVariants({ repoRoot: root });
  const target = targets[0];
  const retired = path.join(target.output, "skills", "example.md");
  const unrelated = path.join(target.output, "notes.txt");

  await unlink(path.join(target.templates, "skills", "example.md.tmpl"));
  await writeFile(unrelated, "preserve me\n", "utf8");
  const stale = await renderVariants({ repoRoot: root, checkOnly: true });
  assert.ok(stale.mismatches.includes(path.relative(root, retired)), "--check must report a retired generated output");

  await renderVariants({ repoRoot: root });
  await assert.rejects(readFile(retired, "utf8"), { code: "ENOENT" });
  assert.equal(await readFile(unrelated, "utf8"), "preserve me\n", "build must preserve unrelated neighboring files");
});

await withFixture(async (root) => {
  await renderVariants({ repoRoot: root });
  const outside = path.resolve(root, "..", `${path.basename(root)}-escape.txt`);
  try {
    await writeFile(outside, "do not delete\n", "utf8");
    await writeFile(
      path.join(root, ".yukichi-generated.json"),
      `${JSON.stringify({ version: 1, target: "claude-code", generated: ["../../escape.txt"] }, null, 2)}\n`,
      "utf8",
    );

    await assert.rejects(renderVariants({ repoRoot: root }), /Invalid generated inventory path/);
    assert.equal(await readFile(outside, "utf8"), "do not delete\n", "escaping inventory entries must not delete files outside the target");
  } finally {
    await rm(outside, { force: true });
  }
});

await withFixture(async (root) => {
  await renderVariants({ repoRoot: root });
  const unrelated = path.join(root, "keep.txt");
  await writeFile(unrelated, "preserve malformed-case neighbor\n", "utf8");
  await writeFile(
    path.join(root, ".yukichi-generated.json"),
    `${JSON.stringify({ version: 1, target: "claude-code", generated: ["skills\\not-portable.md"] }, null, 2)}\n`,
    "utf8",
  );

  await assert.rejects(renderVariants({ repoRoot: root }), /Invalid generated inventory path/);
  assert.equal(await readFile(unrelated, "utf8"), "preserve malformed-case neighbor\n", "malformed inventory entries must not delete neighboring files");
});

process.stdout.write("Build-variant tests passed.\n");
