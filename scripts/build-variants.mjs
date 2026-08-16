import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = path.resolve(scriptDir, "..");
const inventoryName = ".yukichi-generated.json";

function normalize(text) {
  return text.replace(/\r\n/g, "\n");
}

function isWithin(root, candidate, allowRoot = false) {
  const relative = path.relative(root, candidate);
  return (allowRoot && relative === "") || (relative !== "" && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

function ownedPath(relative) {
  if (typeof relative !== "string" || relative.length === 0 || relative.includes("\\") || path.posix.isAbsolute(relative) || path.win32.isAbsolute(relative) || path.posix.normalize(relative) !== relative || relative.split("/").some((part) => part === "" || part === "." || part === "..")) {
    throw new Error(`Invalid generated inventory path: ${JSON.stringify(relative)}`);
  }
  return relative;
}

function managedPath(target, relative) {
  const safeRelative = ownedPath(relative);
  if (!target.managedRoots.some((root) => safeRelative === root || safeRelative.startsWith(`${root}/`))) {
    throw new Error(`Generated inventory path is not managed by ${target.name}: ${safeRelative}`);
  }
  return safeRelative;
}

function targetPath(target, relative, managed = true) {
  const safeRelative = managed ? managedPath(target, relative) : ownedPath(relative);
  const absolute = path.resolve(target.output, ...safeRelative.split("/"));
  if (!isWithin(target.output, absolute)) throw new Error(`Generated path escapes ${target.name}: ${safeRelative}`);
  return absolute;
}

async function assertRealPathWithin(rootReal, candidate, allowRoot = false, label = "path") {
  const resolved = await fs.realpath(candidate);
  if (!isWithin(rootReal, resolved, allowRoot)) throw new Error(`${label} resolves outside ${rootReal}: ${candidate}`);
  return resolved;
}

async function ensureDirectoryWithin(rootLexical, rootReal, directory, label) {
  if (!isWithin(rootLexical, directory, true)) throw new Error(`${label} escapes its root: ${directory}`);
  let current = rootReal;
  const relative = path.relative(rootLexical, directory);
  for (const part of relative === "" ? [] : relative.split(path.sep)) {
    const next = path.join(current, part);
    try {
      await fs.lstat(next);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await fs.mkdir(next);
    }
    current = await assertRealPathWithin(rootReal, next, true, label);
  }
  return current;
}

async function inspectDirectoryWithin(rootLexical, rootReal, directory, label) {
  if (!isWithin(rootLexical, directory, true)) throw new Error(`${label} escapes its root: ${directory}`);
  let current = rootReal;
  const relative = path.relative(rootLexical, directory);
  for (const part of relative === "" ? [] : relative.split(path.sep)) {
    const next = path.join(current, part);
    try {
      await fs.lstat(next);
    } catch (error) {
      if (error.code === "ENOENT") return null;
      throw error;
    }
    current = await assertRealPathWithin(rootReal, next, true, label);
    if (!(await fs.stat(current)).isDirectory()) throw new Error(`${label} is not a directory: ${next}`);
  }
  return current;
}

export async function walkFiles(directory, sourceRootReal = null) {
  const directoryReal = await fs.realpath(directory);
  const rootReal = sourceRootReal ?? directoryReal;
  if (!isWithin(rootReal, directoryReal, true)) throw new Error(`Template source resolves outside src/: ${directory}`);
  const entries = await fs.readdir(directoryReal, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    const absolute = path.join(directoryReal, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Template source contains a symbolic link: ${absolute}`);
    if (entry.isDirectory()) files.push(...(await walkFiles(absolute, rootReal)));
    else if (entry.isFile()) {
      await assertRealPathWithin(rootReal, absolute, false, "Template source");
      files.push(absolute);
    }
  }
  return files;
}

async function readSource(sourceRootReal, file) {
  await assertRealPathWithin(sourceRootReal, file, false, "Template source");
  return fs.readFile(file, "utf8");
}

async function buildFingerprint(sourceRoot, sourceRootReal) {
  const hash = createHash("sha256");
  for (const file of await walkFiles(sourceRoot, sourceRootReal)) {
    hash.update(path.relative(sourceRoot, file).split(path.sep).join("/"));
    hash.update("\0");
    hash.update(normalize(await readSource(sourceRootReal, file)));
    hash.update("\0");
  }
  return hash.digest("hex").slice(0, 12);
}

async function renderText(text, sourceRoot, sourceRootReal, fingerprint, stack = []) {
  let rendered = normalize(text).replaceAll("{{BUILD_FINGERPRINT}}", fingerprint);
  const includePattern = /\{\{\s*include\s+"([^"]+)"\s*\}\}/;
  while (includePattern.test(rendered)) {
    const match = rendered.match(includePattern);
    const includePath = path.resolve(sourceRoot, match[1]);
    if (!isWithin(sourceRoot, includePath)) throw new Error(`Include escapes src/: ${match[1]}`);
    const includeReal = await assertRealPathWithin(sourceRootReal, includePath, false, "Include source");
    if (stack.includes(includeReal)) throw new Error(`Circular include: ${[...stack, includeReal].join(" -> ")}`);
    const replacement = (await renderText(await readSource(sourceRootReal, includeReal), sourceRoot, sourceRootReal, fingerprint, [...stack, includeReal])).trimEnd();
    rendered = `${rendered.slice(0, match.index)}${replacement}${rendered.slice(match.index + match[0].length)}`;
  }
  if (/\{\{[^}]+\}\}/.test(rendered)) throw new Error("Generated output contains an unresolved template token.");
  return `${rendered.trimEnd()}\n`;
}

export function outputName(relativeTemplate) {
  return relativeTemplate.endsWith(".tmpl") ? relativeTemplate.slice(0, -".tmpl".length) : relativeTemplate;
}

function inventoryText(target, generated) {
  return `${JSON.stringify({ version: 1, target: target.name, generated }, null, 2)}\n`;
}

async function existingTargetPath(target, targetRootReal, relative, managed = true) {
  const output = targetPath(target, relative, managed);
  try {
    await fs.lstat(output);
  } catch (error) {
    if (error.code === "ENOENT") return { output, exists: false };
    throw error;
  }
  await assertRealPathWithin(targetRootReal, output, false, "Generated path");
  return { output, exists: true };
}

async function readInventory(target, targetRootReal) {
  const inventory = await existingTargetPath(target, targetRootReal, inventoryName, false);
  if (!inventory.exists) return null;
  let parsed;
  try { parsed = JSON.parse(await fs.readFile(inventory.output, "utf8")); } catch (error) { throw new Error(`Invalid generated inventory for ${target.name}: ${error.message}`); }
  if (!parsed || parsed.version !== 1 || parsed.target !== target.name || !Array.isArray(parsed.generated) || parsed.generated.some((entry) => typeof entry !== "string")) throw new Error(`Invalid generated inventory for ${target.name}`);
  const generated = parsed.generated.map((entry) => managedPath(target, entry));
  if (new Set(generated).size !== generated.length) throw new Error(`Invalid generated inventory for ${target.name}`);
  return generated;
}

async function writeOwnedFile(target, targetRootReal, relative, contents, managed = true) {
  const output = targetPath(target, relative, managed);
  await ensureDirectoryWithin(target.output, targetRootReal, path.dirname(output), "Generated output parent");
  const existing = await existingTargetPath(target, targetRootReal, relative, managed);
  await fs.writeFile(existing.output, contents, "utf8");
}

async function preflightRetired(target, targetRootReal, retired) {
  const files = [];
  for (const relative of retired) {
    const existing = await existingTargetPath(target, targetRootReal, relative);
    if (!existing.exists) continue;
    const metadata = await fs.lstat(existing.output);
    if (!metadata.isFile()) throw new Error(`Refusing to delete non-file generated path: ${relative}`);
    files.push(existing.output);
  }
  return files;
}

export async function renderTarget(target, sourceRoot, sourceRootReal, fingerprint, checkOnly, repoRootReal) {
  const outputs = (await walkFiles(target.templates, sourceRootReal)).map((template) => ({ template, relative: managedPath(target, outputName(path.relative(target.templates, template)).split(path.sep).join("/")) })).sort((left, right) => (left.relative < right.relative ? -1 : left.relative > right.relative ? 1 : 0));
  const generated = outputs.map(({ relative }) => relative);
  if (generated.includes(inventoryName)) throw new Error(`${target.name} template conflicts with generated inventory name`);

  let targetRootReal;
  if (checkOnly) {
    targetRootReal = await inspectDirectoryWithin(target.repoRoot, repoRootReal, target.output, `Target root ${target.name}`);
    if (targetRootReal === null) {
      return [inventoryName, ...generated].map((relative) => path.relative(target.repoRoot, targetPath(target, relative, relative !== inventoryName)));
    }
  } else {
    await ensureDirectoryWithin(target.repoRoot, repoRootReal, target.output, `Target root ${target.name}`);
    targetRootReal = await assertRealPathWithin(repoRootReal, target.output, true, `Target root ${target.name}`);
  }
  const priorGenerated = await readInventory(target, targetRootReal);
  const retired = (priorGenerated ?? []).filter((relative) => !generated.includes(relative));
  const expectedInventory = inventoryText(target, generated);
  const mismatches = [];

  if (checkOnly) {
    const inventory = await existingTargetPath(target, targetRootReal, inventoryName, false);
    const currentInventory = inventory.exists ? normalize(await fs.readFile(inventory.output, "utf8")) : null;
    if (currentInventory !== expectedInventory) mismatches.push(path.relative(target.repoRoot, inventory.output));
    for (const { template, relative } of outputs) {
      const output = await existingTargetPath(target, targetRootReal, relative);
      const current = output.exists ? normalize(await fs.readFile(output.output, "utf8")) : null;
      const rendered = await renderText(await readSource(sourceRootReal, template), sourceRoot, sourceRootReal, fingerprint, [await fs.realpath(template)]);
      if (current !== rendered) mismatches.push(path.relative(target.repoRoot, output.output));
    }
    for (const relative of retired) if ((await existingTargetPath(target, targetRootReal, relative)).exists) mismatches.push(path.relative(target.repoRoot, targetPath(target, relative)));
    return mismatches;
  }

  const deletions = await preflightRetired(target, targetRootReal, retired);
  for (const file of deletions) await fs.unlink(file);
  for (const { template, relative } of outputs) await writeOwnedFile(target, targetRootReal, relative, await renderText(await readSource(sourceRootReal, template), sourceRoot, sourceRootReal, fingerprint, [await fs.realpath(template)]));
  await writeOwnedFile(target, targetRootReal, inventoryName, expectedInventory, false);
  return [];
}

export async function renderVariants({ repoRoot = defaultRepoRoot, checkOnly = false } = {}) {
  const absoluteRepoRoot = path.resolve(repoRoot);
  const repoRootReal = await fs.realpath(absoluteRepoRoot);
  const sourceRoot = path.join(absoluteRepoRoot, "src");
  const sourceRootReal = await assertRealPathWithin(repoRootReal, sourceRoot, false, "Source root");
  const targets = [
    { name: "claude-code", templates: path.join(sourceRoot, "targets", "claude-code", "plugin"), output: absoluteRepoRoot, repoRoot: absoluteRepoRoot, managedRoots: [".claude-plugin/plugin.json", "agents", "commands", "skills"] },
    { name: "codex", templates: path.join(sourceRoot, "targets", "codex", "plugin"), output: path.join(absoluteRepoRoot, "dist", "codex", "yukichi"), repoRoot: absoluteRepoRoot, managedRoots: [".codex-plugin/plugin.json", "skills"] },
  ];
  for (const target of targets) if (!isWithin(absoluteRepoRoot, target.output, true)) throw new Error(`Target output escapes repository root: ${target.name}`);
  const fingerprint = await buildFingerprint(sourceRoot, sourceRootReal);
  const mismatches = [];
  for (const target of targets) mismatches.push(...(await renderTarget(target, sourceRoot, sourceRootReal, fingerprint, checkOnly, repoRootReal)));
  return { fingerprint, mismatches, targets, repoRoot: repoRootReal };
}

async function main() {
  const checkOnly = process.argv.includes("--check");
  const { fingerprint, mismatches } = await renderVariants({ checkOnly });
  if (checkOnly && mismatches.length) { process.stderr.write("Generated outputs are stale:\n"); for (const file of mismatches) process.stderr.write(`- ${file}\n`); process.exitCode = 1; }
  else process.stdout.write(checkOnly ? `Generated outputs are current (${fingerprint}).\n` : `Built Claude Code and Codex variants (${fingerprint}).\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
