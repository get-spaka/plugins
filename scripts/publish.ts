// Publishes each plugin whose version npm's registry does not have yet, from
// GitHub Actions with provenance: npm's trusted publishing, with no token
// (each package's trusted publisher is this repository's publish.yml, set by
// scripts/first-publish.sh). Run after the plugins are built and checked.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pluginFolders } from "./check-plugins.ts";

const root = join(import.meta.dirname, "..");
const dry = process.argv.includes("--dry-run");

for (const folder of pluginFolders(root)) {
  const dir = join(root, "plugins", folder);
  const { name, version } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as {
    name: string;
    version: string;
  };
  const path = `https://registry.npmjs.org/${name.replace("/", "%2f")}`;
  // A plugin npm does not know yet is first published by hand (scripts/first-publish.sh).
  if ((await fetch(path)).status === 404) {
    console.log(`${name} is not on npm yet: its first publish is scripts/first-publish.sh ${folder}.`);
    continue;
  }
  const response = await fetch(`${path}/${version}`);
  if (response.ok) {
    console.log(`${name} ${version} is already on npm.`);
    continue;
  }
  if (response.status !== 404) throw new Error(`npm's registry answered ${response.status} for ${name} ${version}.`);
  console.log(`Publishing ${name} ${version}${dry ? " (dry run)" : ""}…`);
  execFileSync("npm", ["publish", "--access", "public", "--provenance", ...(dry ? ["--dry-run"] : [])], {
    cwd: dir,
    stdio: "inherit",
  });
}
