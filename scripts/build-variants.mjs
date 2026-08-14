import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const sourceRoot = path.join(repoRoot, "src");
const checkOnly = process.argv.includes("--check");

const targets = [
  {
    name: "claude-code",
    templates: path.join(sourceRoot, "targets", "claude-code", "plugin"),
    output: repoRoot,
  },
  {
    name: "codex",
    templates: path.join(sourceRoot, "targets", "codex", "plugin"),
    output: path.join(repoRoot, "dist", "codex", "yukichi"),
  },
];

async function walkFiles(directory) {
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

async function buildFingerprint() {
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

async function renderText(text, fingerprint, stack = []) {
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
    const replacement = (await renderText(includeText, fingerprint, [...stack, includePath])).trimEnd();
    rendered = `${rendered.slice(0, match.index)}${replacement}${rendered.slice(match.index + match[0].length)}`;
  }

  if (/\{\{[^}]+\}\}/.test(rendered)) {
    throw new Error("Generated output contains an unresolved template token.");
  }

  return `${rendered.trimEnd()}\n`;
}

function outputName(relativeTemplate) {
  return relativeTemplate.endsWith(".tmpl")
    ? relativeTemplate.slice(0, -".tmpl".length)
    : relativeTemplate;
}

async function renderTarget(target, fingerprint) {
  const templates = await walkFiles(target.templates);
  const mismatches = [];

  for (const template of templates) {
    const relativeTemplate = path.relative(target.templates, template);
    const output = path.join(target.output, outputName(relativeTemplate));
    const rendered = await renderText(await fs.readFile(template, "utf8"), fingerprint, [template]);

    if (checkOnly) {
      let current = null;
      try {
        current = normalize(await fs.readFile(output, "utf8"));
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
      if (current !== rendered) mismatches.push(path.relative(repoRoot, output));
      continue;
    }

    await fs.mkdir(path.dirname(output), { recursive: true });
    await fs.writeFile(output, rendered, "utf8");
  }

  return mismatches;
}

const fingerprint = await buildFingerprint();
const mismatches = [];

for (const target of targets) {
  mismatches.push(...(await renderTarget(target, fingerprint)));
}

if (checkOnly && mismatches.length > 0) {
  process.stderr.write("Generated outputs are stale:\n");
  for (const file of mismatches) process.stderr.write(`- ${file}\n`);
  process.exitCode = 1;
} else if (checkOnly) {
  process.stdout.write(`Generated outputs are current (${fingerprint}).\n`);
} else {
  process.stdout.write(`Built Claude Code and Codex variants (${fingerprint}).\n`);
}

