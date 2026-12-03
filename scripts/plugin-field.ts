// The `spaka` field of a plugin's package.json (ADR 0020), read as Spaka
// reads it (apps/desktop/src/main/packages/plugins.ts in get-spaka/spaka):
// what the plugin gives a website, the secrets it needs, those kept from the
// website's server (Q662), its settings (Q664), its setup module (Q663) and
// the Markdown file of its note for the agent. Kept in step with Spaka's
// reader.

export type PluginSecret = {
  name: string;
  purpose: string;
  where?: string;
  optional?: boolean;
  /** false: kept by Spaka for the plugin's setup, never given to the website's server (Q662). */
  server?: false;
};
/** A value of the plugin's that is not secret (Q664): `{domain}` in its default is the website's published domain. */
export type PluginSetting = { name: string; label: string; purpose: string; default?: string };
export type PluginField = {
  gives: string;
  secrets: PluginSecret[];
  settings?: PluginSetting[];
  /** The path of its setup module in the package (Q663). */
  setup?: string;
  agent?: string;
};

/** A secret's name, as modules read it: RESEND_API_KEY. */
const SECRET_NAME = /^[A-Z][A-Z0-9_]{0,63}$/;
/** What it gives is one sentence, shown in the website's settings. */
const MOST_GIVES = 160;
const MOST_SECRETS = 8;
const MOST_SETTINGS = 8;
const MOST_LABEL = 40;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** The `spaka` field read, or what is wrong with it. */
export function readPluginField(field: unknown): PluginField | { problems: string[] } {
  if (!field || typeof field !== "object" || Array.isArray(field))
    return { problems: ["spaka must be an object: { gives, secrets, agent }."] };
  const f = field as Record<string, unknown>;
  const problems: string[] = [];
  const gives = text(f.gives);
  if (!gives) problems.push("spaka.gives must say in one sentence what the plugin gives a website.");
  else if (gives.length > MOST_GIVES) problems.push(`spaka.gives is longer than ${MOST_GIVES} characters.`);
  const secrets: PluginSecret[] = [];
  if (f.secrets !== undefined) {
    if (!Array.isArray(f.secrets)) problems.push("spaka.secrets must be a list.");
    else if (f.secrets.length > MOST_SECRETS) problems.push(`spaka.secrets lists more than ${MOST_SECRETS} secrets.`);
    else
      for (const [i, s] of f.secrets.entries()) {
        const secret = (s ?? {}) as Record<string, unknown>;
        const name = text(secret.name);
        const purpose = text(secret.purpose);
        if (!SECRET_NAME.test(name))
          problems.push(`spaka.secrets[${i}].name must be capitals, digits and underscores: RESEND_API_KEY.`);
        if (!purpose) problems.push(`spaka.secrets[${i}].purpose must say what the secret is for.`);
        if (secret.where !== undefined && !text(secret.where))
          problems.push(`spaka.secrets[${i}].where, when given, must say where to find it.`);
        if (secret.optional !== undefined && typeof secret.optional !== "boolean")
          problems.push(`spaka.secrets[${i}].optional must be true or false.`);
        if (secret.server !== undefined && typeof secret.server !== "boolean")
          problems.push(`spaka.secrets[${i}].server must be true or false.`);
        if (secrets.some((other) => other.name === name)) problems.push(`spaka.secrets names ${name} twice.`);
        secrets.push({
          name,
          purpose,
          ...(text(secret.where) ? { where: text(secret.where) } : {}),
          ...(secret.optional === true ? { optional: true } : {}),
          ...(secret.server === false ? { server: false as const } : {}),
        });
      }
  }
  const settings: PluginSetting[] = [];
  if (f.settings !== undefined) {
    if (!Array.isArray(f.settings)) problems.push("spaka.settings must be a list.");
    else if (f.settings.length > MOST_SETTINGS)
      problems.push(`spaka.settings lists more than ${MOST_SETTINGS} settings.`);
    else
      for (const [i, s] of f.settings.entries()) {
        const setting = (s ?? {}) as Record<string, unknown>;
        const name = text(setting.name);
        const label = text(setting.label);
        const purpose = text(setting.purpose);
        if (!SECRET_NAME.test(name))
          problems.push(`spaka.settings[${i}].name must be capitals, digits and underscores: EMAIL_FROM.`);
        if (!label || label.length > MOST_LABEL)
          problems.push(`spaka.settings[${i}].label must name it in at most ${MOST_LABEL} characters.`);
        if (!purpose) problems.push(`spaka.settings[${i}].purpose must say what the setting is for.`);
        if (setting.default !== undefined && (typeof setting.default !== "string" || setting.default.length > 200))
          problems.push(`spaka.settings[${i}].default, when given, must be text of at most 200 characters.`);
        if (settings.some((other) => other.name === name) || secrets.some((other) => other.name === name))
          problems.push(`spaka.settings names ${name} twice, or as a secret too.`);
        settings.push({
          name,
          label,
          purpose,
          ...(typeof setting.default === "string" && setting.default.trim() ? { default: setting.default.trim() } : {}),
        });
      }
  }
  let setup: string | undefined;
  if (f.setup !== undefined) {
    setup = text(f.setup);
    if (!/^[\w.-]+(\/[\w.-]+)*\.m?js$/.test(setup) || setup.split("/").includes(".."))
      problems.push("spaka.setup must be the path of a JavaScript module inside the package, such as dist/setup.js.");
  }
  let agent: string | undefined;
  if (f.agent !== undefined) {
    agent = text(f.agent);
    if (!/^[\w.-]+(\/[\w.-]+)*\.md$/.test(agent) || agent.split("/").includes(".."))
      problems.push("spaka.agent must be the path of a Markdown file inside the package, such as AGENT.md.");
  }
  return problems.length
    ? { problems }
    : {
        gives,
        secrets,
        ...(settings.length ? { settings } : {}),
        ...(setup ? { setup } : {}),
        ...(agent ? { agent } : {}),
      };
}
