import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = path.resolve(scriptDir, "..");
const inventoryName = ".yukichi-generated.json";

export async function walkFiles(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkFiles(absolute)));
    } else if (entry.isFile()) {
      files.push(absolute);
    }
  }

  return files;
}

function normalize(text) {
  return text.replace(/\r\n/g, "\n");
}

function isWithin(root, candidate, allowRoot = false) {
  const relative = path.relative(root, candidate);
  return (allowRoot && relative === "") || (relative !== "" && !relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

function ownedPath(relative) {
  if (
    typeof relative !== "string" ||
    relative.length === 0 ||
    relative.includes("\\") ||
    path.posix.isAbsolute(relative) ||
    path.win32.isAbsolute(relative) ||
    path.posix.normalize(relative) !== relative ||
    relative.split("/").some((part) => part === "" || part === "." || part === "..")
  ) {
    throw new Error(`Invalid generated inventory path: ${JSON.stringify(relative)}`);
  }
  return relative;
}

function outputPath(target, relative) {
  const safeRelative = ownedPath(relative);
  const absolute = path.resolve(target.output, ...safeRelative.split("/"));
  if (!isWithin(target.output, absolute)) {
    throw new Error(`Generated inventory path escapes ${target.name}: ${safeRelative}`);
  }
  return absolute;
}

async function assertRealPathWithin(root, candidate, allowRoot = false) {
  const resolved = await fs.realpath(candidate);
  if (!isWithin(root, resolved, allowRoot)) {
    throw new Error(`Generated path resolves outside ${root}: ${candidate}`);
  }
  return resolved;
}

async function existingOwnedPath(target, targetRootReal, relative) {
  const output = outputPath(target, relative);
  try {
    await fs.lstat(output);
  } catch (error) {
    if (error.code === "ENOENT") return { output, exists: false };
    throw error;
  }
  await assertRealPathWithin(targetRootReal, output);
  return { output, exists: true };
}

async function buildFingerprint(sourceRoot) {
  const hash = createHash("sha256");
  const files = await walkFiles(sourceRoot);

  for (const file of files) {
    const relative = path.relative(sourceRoot, file).split(path.sep).join("/");
    hash.update(relative);
    hash.update("\0");
    hash.update(normalize(await fs.readFile(file, "utf8")));
    hash.update("\0");
  }

  return hash.digest("hex").slice(0, 12);
}

async function renderText(text, sourceRoot, fingerprint, stack = []) {
  let rendered = normalize(text).replaceAll("{{BUILD_FINGERPRINT}}", fingerprint);
  const includePattern = /\{\{\s*include\s+"([^"]+)"\s*\}\}/;

  while (includePattern.test(rendered)) {
    const match = rendered.match(includePattern);
    const includeName = match[1];
    const includePath = path.resolve(sourceRoot, includeName);
    const relative = path.relative(sourceRoot, includePath);

    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error(`Include escapes src/: ${includeName}`);
    }
    if (stack.includes(includePath)) {
      throw new Error(`Circular include: ${[...stack, includePath].join(" -> ")}`);
    }

    const includeText = await fs.readFile(includePath, "utf8");
    const replacement = (await renderText(includeText, sourceRoot, fingerprint, [...stack, includePath])).trimEnd();
    rendered = `${rendered.slice(0, match.index)}${replacement}${rendered.slice(match.index + match[0].length)}`;
  }

  if (/\{\{[^}]+\}\}/.test(rendered)) {
    throw new Error("Generated output contains an unresolved template token.");
  }

  return `${rendered.trimEnd()}\n`;
}

export function outputName(relativeTemplate) {
  return relativeTemplate.endsWith(".tmpl")
    ? relativeTemplate.slice(0, -".tmpl".length)
    : relativeTemplate;
}

function inventoryText(target, generated) {
  return `${JSON.stringify({ version: 1, target: target.name, generated }, null, 2)}\n`;
}

async function readInventory(target, targetRootReal) {
  const inventory = await existingOwnedPath(target, targetRootReal, inventoryName);
  if (!inventory.exists) return null;

  let parsed;
  try {
    parsed = JSON.parse(await fs.readFile(inventory.output, "utf8"));
  } catch (error) {
    throw new Error(`Invalid generated inventory for ${target.name}: ${error.message}`);
  }

  if (
    !parsed ||
    parsed.version !== 1 ||
    parsed.target !== target.name ||
    !Array.isArray(parsed.generated) ||
    parsed.generated.some((entry) => typeof entry !== "string")
  ) {
    throw new Error(`Invalid generated inventory for ${target.name}`);
  }

  const generated = parsed.generated.map(ownedPath);
  if (new Set(generated).size !== generated.length) {
    throw new Error(`Invalid generated inventory for ${target.name}`);
  }
  return generated;
}

async function writeOwnedFile(target, targetRootReal, relative, contents) {
  const output = outputPath(target, relative);
  await fs.mkdir(path.dirname(output), { recursive: true });
  await assertRealPathWithin(targetRootReal, path.dirname(output), true);
  const existing = await existingOwnedPath(target, targetRootReal, relative);
  await fs.writeFile(existing.output, contents, "utf8");
}

async function deleteRetiredFile(target, targetRootReal, relative) {
  const existing = await existingOwnedPath(target, targetRootReal, relative);
  if (!existing.exists) return;
  const metadata = await fs.lstat(existing.output);
  if (!metadata.isFile()) {
    throw new Error(`Refusing to delete non-file generated path: ${relative}`);
  }
  await fs.unlink(existing.output);
}

export async function renderTarget(target, sourceRoot, fingerprint, checkOnly) {
  const outputs = (await walkFiles(target.templates))
    .map((template) => ({
      template,
      relative: outputName(path.relative(target.templates, template)).split(path.sep).join("/"),
    }))
    .sort((left, right) => (left.relative < right.relative ? -1 : left.relative > right.relative ? 1 : 0));
  const generated = outputs.map(({ relative }) => relative);

  if (generated.includes(inventoryName)) {
    throw new Error(`${target.name} template conflicts with generated inventory name`);
  }

  const targetExists = await fs.access(target.output).then(() => true, (error) => {
    if (error.code === "ENOENT") return false;
    throw error;
  });
  if (!targetExists && checkOnly) {
    return [path.relative(target.repoRoot, path.join(target.output, inventoryName)), ...generated.map((relative) => path.relative(target.repoRoot, outputPath(target, relative)))];
  }

  if (!targetExists) await fs.mkdir(target.output, { recursive: true });
  const targetRootReal = await fs.realpath(target.output);
  const priorGenerated = await readInventory(target, targetRootReal);
  const expectedInventory = inventoryText(target, generated);
  const mismatches = [];
  const retired = (priorGenerated ?? []).filter((relative) => !generated.includes(relative));

  if (checkOnly) {
    const inventory = await existingOwnedPath(target, targetRootReal, inventoryName);
    const currentInventory = inventory.exists ? normalize(await fs.readFile(inventory.output, "utf8")) : null;
    if (currentInventory !== expectedInventory) mismatches.push(path.relative(target.repoRoot, inventory.output));

    for (const { template, relative } of outputs) {
      const output = await existingOwnedPath(target, targetRootReal, relative);
      const current = output.exists ? normalize(await fs.readFile(output.output, "utf8")) : null;
      const rendered = await renderText(await fs.readFile(template, "utf8"), sourceRoot, fingerprint, [template]);
      if (current !== rendered) mismatches.push(path.relative(target.repoRoot, output.output));
    }
    for (const relative of retired) {
      const output = await existingOwnedPath(target, targetRootReal, relative);
      if (output.exists) mismatches.push(path.relative(target.repoRoot, output.output));
    }
    return mismatches;
  }

  for (const relative of retired) await existingOwnedPath(target, targetRootReal, relative);
  for (const relative of retired) await deleteRetiredFile(target, targetRootReal, relative);

  for (const { template, relative } of outputs) {
    const rendered = await renderText(await fs.readFile(template, "utf8"), sourceRoot, fingerprint, [template]);
    await writeOwnedFile(target, targetRootReal, relative, rendered);
  }
  await writeOwnedFile(target, targetRootReal, inventoryName, expectedInventory);
  return [];
}

export async function renderVariants({ repoRoot = defaultRepoRoot, checkOnly = false } = {}) {
  const absoluteRepoRoot = path.resolve(repoRoot);
  const repoRootReal = await fs.realpath(absoluteRepoRoot);
  const sourceRoot = path.join(absoluteRepoRoot, "src");
  const targets = [
    {
      name: "claude-code",
      templates: path.join(sourceRoot, "targets", "claude-code", "plugin"),
      output: absoluteRepoRoot,
      repoRoot: absoluteRepoRoot,
    },
    {
      name: "codex",
      templates: path.join(sourceRoot, "targets", "codex", "plugin"),
      output: path.join(absoluteRepoRoot, "dist", "codex", "yukichi"),
      repoRoot: absoluteRepoRoot,
    },
  ];

  for (const target of targets) {
    if (!isWithin(absoluteRepoRoot, target.output, true)) {
      throw new Error(`Target output escapes repository root: ${target.name}`);
    }
  }

  const fingerprint = await buildFingerprint(sourceRoot);
  const mismatches = [];
  for (const target of targets) {
    mismatches.push(...(await renderTarget(target, sourceRoot, fingerprint, checkOnly)));
  }
  return { fingerprint, mismatches, targets, repoRoot: repoRootReal };
}

async function main() {
  const checkOnly = process.argv.includes("--check");
  const { fingerprint, mismatches } = await renderVariants({ checkOnly });

  if (checkOnly && mismatches.length > 0) {
    process.stderr.write("Generated outputs are stale:\n");
    for (const file of mismatches) process.stderr.write(`- ${file}\n`);
    process.exitCode = 1;
  } else if (checkOnly) {
    process.stdout.write(`Generated outputs are current (${fingerprint}).\n`);
  } else {
    process.stdout.write(`Built Claude Code and Codex variants (${fingerprint}).\n`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
