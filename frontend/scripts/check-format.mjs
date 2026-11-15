import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import * as prettier from "prettier";

const repositoryRoot = execFileSync("git", ["rev-parse", "--show-toplevel"], {
  encoding: "utf8",
}).trim();

function git(args) {
  try {
    return execFileSync("git", args, {
      cwd: repositoryRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
      .split(/\r?\n/)
      .map((file) => file.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

const changedFiles = new Set();
if (process.env.GITHUB_ACTIONS === "true") {
  const range = process.env.GITHUB_BASE_REF
    ? `origin/${process.env.GITHUB_BASE_REF}...HEAD`
    : "HEAD^..HEAD";
  for (const file of git(["diff", "--name-only", range]))
    changedFiles.add(file);
} else {
  for (const file of git(["diff", "--name-only", "HEAD"]))
    changedFiles.add(file);
  for (const file of git(["ls-files", "--others", "--exclude-standard"])) {
    changedFiles.add(file);
  }
}

const files = [...changedFiles]
  .filter((file) => file.startsWith("frontend/"))
  .filter((file) => /\.(?:css|html|js|jsx|json|md|mjs|ts|tsx)$/.test(file))
  .filter((file) => existsSync(path.join(repositoryRoot, file)))
  .sort();

if (files.length === 0) {
  console.log("No changed frontend files to format-check.");
  process.exit(0);
}

const writeMode = process.argv.includes("--write");
const unformatted = [];
for (const file of files) {
  const absolutePath = path.join(repositoryRoot, file);
  const source = readFileSync(absolutePath, "utf8");
  const config = (await prettier.resolveConfig(absolutePath)) ?? {};
  const formatted = await prettier.format(source, {
    ...config,
    filepath: absolutePath,
  });
  if (source !== formatted) {
    if (writeMode) writeFileSync(absolutePath, formatted, "utf8");
    else unformatted.push(file);
  }
}

if (writeMode) {
  console.log("Formatted changed frontend files.");
  process.exit(0);
}

if (unformatted.length > 0) {
  console.error("Prettier check failed:");
  for (const file of unformatted) console.error(` - ${file}`);
  process.exit(1);
}

console.log(`Prettier check passed: ${files.length} changed frontend files.`);
