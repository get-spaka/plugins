// The `spaka` field of a plugin's package.json (ADR 0020), read as Spaka
// reads it (apps/desktop/src/main/packages/plugins.ts in get-spaka/spaka):
// what the plugin gives a website, the secrets it needs, and the Markdown
// file of its note for the agent. Kept in step with Spaka's reader.

export type PluginSecret = { name: string; purpose: string; where?: string; optional?: boolean };
export type PluginField = { gives: string; secrets: PluginSecret[]; agent?: string };

/** A secret's name, as modules read it: RESEND_API_KEY. */
const SECRET_NAME = /^[A-Z][A-Z0-9_]{0,63}$/;
/** What it gives is one sentence, shown in the website's settings. */
const MOST_GIVES = 160;
const MOST_SECRETS = 8;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** The field read, or what is wrong with it. */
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
        if (secrets.some((other) => other.name === name)) problems.push(`spaka.secrets names ${name} twice.`);
        secrets.push({
          name,
          purpose,
          ...(text(secret.where) ? { where: text(secret.where) } : {}),
          ...(secret.optional === true ? { optional: true } : {}),
        });
      }
  }
  let agent: string | undefined;
  if (f.agent !== undefined) {
    agent = text(f.agent);
    if (!/^[\w.-]+(\/[\w.-]+)*\.md$/.test(agent) || agent.split("/").includes(".."))
      problems.push("spaka.agent must be the path of a Markdown file inside the package, such as AGENT.md.");
  }
  return problems.length ? { problems } : { gives, secrets, ...(agent ? { agent } : {}) };
}
