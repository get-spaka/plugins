// Checks each plugin before it is published: its name under @get-spaka,
// its repository (npm refuses provenance from another), its `spaka` field
// as Spaka reads it, its note for the agent, its setup module's source, its
// licence and the line of its CHANGELOG for the version.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { readPluginField } from "./plugin-field.ts";

export const REPOSITORY = "git+https://github.com/get-spaka/plugins.git";
/** The longest note for the agent Spaka reads. */
const MOST_NOTE_BYTES = 20 * 1024;

/** What is wrong with the plugin in `dir`, the folder plugins/<folder>. */
export function pluginProblems(dir: string, folder: string): string[] {
  const problems: string[] = [];
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  } catch {
    return ["package.json is missing or does not read as JSON."];
  }
  const name = `@get-spaka/${folder}`;
  if (json.name !== name) problems.push(`its name must be ${name}, after its folder.`);
  if (typeof json.version !== "string" || !/^\d+\.\d+\.\d+$/.test(json.version))
    problems.push("its version must be major.minor.patch.");
  if (json.license !== "MIT" || !existsSync(join(dir, "LICENSE")))
    problems.push("it needs license MIT and a LICENSE file.");
  const repository = json.repository as { url?: string; directory?: string } | undefined;
  if (repository?.url !== REPOSITORY || repository.directory !== `plugins/${folder}`)
    problems.push(`its repository must be { "url": "${REPOSITORY}", "directory": "plugins/${folder}" }.`);
  const publish = json.publishConfig as { access?: string; provenance?: boolean } | undefined;
  if (publish?.access !== "public" || publish.provenance !== true)
    problems.push('its publishConfig must be { "access": "public", "provenance": true }.');
  const files = Array.isArray(json.files) ? (json.files as string[]) : [];
  if (!files.includes("dist")) problems.push('its files must list "dist".');
  if (!files.includes("CHANGELOG.md")) problems.push('its files must list "CHANGELOG.md".');
  const field = readPluginField(json.spaka);
  if ("problems" in field) problems.push(...field.problems);
  else if (field.agent) {
    const note = join(dir, field.agent);
    if (!existsSync(note)) problems.push(`its note for the agent, ${field.agent}, is missing.`);
    else if (statSync(note).size > MOST_NOTE_BYTES) problems.push(`${field.agent} is larger than 20 kB.`);
    if (!files.includes(field.agent)) problems.push(`its files must list ${field.agent}, its note for the agent.`);
  }
  // Its setup module is built from src/ into dist/, which the package's files list (Q663).
  if (!("problems" in field) && field.setup) {
    const source = /^dist\/(.+)\.m?js$/.exec(field.setup)?.[1];
    if (!source || !existsSync(join(dir, "src", `${source}.ts`)))
      problems.push(
        `its setup module ${field.setup} must be built from src/, such as dist/setup.js from src/setup.ts.`,
      );
  }
  const changelog = existsSync(join(dir, "CHANGELOG.md")) ? readFileSync(join(dir, "CHANGELOG.md"), "utf8") : "";
  if (!new RegExp(`^## ${String(json.version).replace(/\./g, "\\.")}$`, "m").test(changelog))
    problems.push(`its CHANGELOG.md has no "## ${json.version}" heading.`);
  return problems;
}

/** The plugins' folders, by name. */
export const pluginFolders = (root: string) =>
  readdirSync(join(root, "plugins"))
    .filter((f) => statSync(join(root, "plugins", f)).isDirectory())
    .sort();

if (import.meta.main) {
  const root = join(import.meta.dirname, "..");
  let failed = false;
  for (const folder of pluginFolders(root)) {
    const problems = pluginProblems(join(root, "plugins", folder), folder);
    if (problems.length) {
      failed = true;
      console.error(`plugins/${folder}:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    } else console.log(`plugins/${folder}: ready`);
  }
  if (failed) process.exit(1);
}
