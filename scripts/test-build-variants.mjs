import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile, mkdir, unlink } from "node:fs/promises";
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

process.stdout.write("Build-variant tests passed.\n");
