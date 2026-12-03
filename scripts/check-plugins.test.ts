import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { pluginProblems } from "./check-plugins.ts";
import { readPluginField } from "./plugin-field.ts";

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A copy of the trial plugin, its package.json changed by `change`. */
function copy(change: (json: Record<string, unknown>) => void = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), "plugin-"));
  made.push(dir);
  cpSync(join(import.meta.dirname, "..", "plugins", "hello"), dir, {
    recursive: true,
    filter: (src) => !/node_modules|dist/.test(src),
  });
  const json = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  change(json);
  writeFileSync(join(dir, "package.json"), JSON.stringify(json));
  return dir;
}

test("the trial plugin is ready to publish", () => {
  expect(pluginProblems(copy(), "hello")).toEqual([]);
});

test("a plugin named after another folder, or from another repository, is refused", () => {
  expect(pluginProblems(copy(), "other")).toContain("its name must be @get-spaka/other, after its folder.");
  const elsewhere = copy((json) => {
    json.repository = { url: "git+https://github.com/someone/plugins.git", directory: "plugins/hello" };
  });
  expect(pluginProblems(elsewhere, "hello").join()).toMatch(/its repository must be/);
});

test("a version without its CHANGELOG line, or a note left out of files, is refused", () => {
  const dir = copy((json) => {
    json.version = "0.2.0";
    json.files = ["dist", "CHANGELOG.md"];
  });
  expect(pluginProblems(dir, "hello")).toEqual([
    "its files must list AGENT.md, its note for the agent.",
    'its CHANGELOG.md has no "## 0.2.0" heading.',
  ]);
});

test("the spaka field is read as Spaka reads it", () => {
  expect(
    readPluginField({
      gives: " Sends e-mail. ",
      secrets: [{ name: "RESEND_API_KEY", purpose: "Resend's key", optional: true }],
      agent: "AGENT.md",
    }),
  ).toEqual({
    gives: "Sends e-mail.",
    secrets: [{ name: "RESEND_API_KEY", purpose: "Resend's key", optional: true }],
    agent: "AGENT.md",
  });
  expect(readPluginField({ secrets: [{ name: "key" }], agent: "../x.md" })).toEqual({
    problems: [
      "spaka.gives must say in one sentence what the plugin gives a website.",
      "spaka.secrets[0].name must be capitals, digits and underscores: RESEND_API_KEY.",
      "spaka.secrets[0].purpose must say what the secret is for.",
      "spaka.agent must be the path of a Markdown file inside the package, such as AGENT.md.",
    ],
  });
});

test("the e-mail plugin is ready to publish, its setup module built from src/ (Q663)", () => {
  const dir = mkdtempSync(join(tmpdir(), "plugin-"));
  made.push(dir);
  cpSync(join(import.meta.dirname, "..", "plugins", "email"), dir, {
    recursive: true,
    filter: (src) => !/node_modules|dist/.test(src),
  });
  expect(pluginProblems(dir, "email")).toEqual([]);
  rmSync(join(dir, "src", "setup.ts"));
  expect(pluginProblems(dir, "email")).toContain(
    "its setup module dist/setup.js must be built from src/, such as dist/setup.js from src/setup.ts.",
  );
});

test("settings, a secret kept from the server and a setup module, read as Spaka reads them (Q662-Q664)", () => {
  expect(
    readPluginField({
      gives: "x",
      secrets: [{ name: "A", purpose: "a", server: false }],
      settings: [{ name: "B", label: "B", purpose: "b", default: "hello@{domain}" }],
      setup: "dist/setup.js",
    }),
  ).toEqual({
    gives: "x",
    secrets: [{ name: "A", purpose: "a", server: false }],
    settings: [{ name: "B", label: "B", purpose: "b", default: "hello@{domain}" }],
    setup: "dist/setup.js",
  });
  expect(readPluginField({ gives: "x", setup: "../setup.js" })).toEqual({
    problems: ["spaka.setup must be the path of a JavaScript module inside the package, such as dist/setup.js."],
  });
});
