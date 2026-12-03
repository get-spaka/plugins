// Spaka's trial plugin (ADR 0020): one function, and one secret the maker
// gives when the agent adds it, to try the whole chain: published with
// provenance from get-spaka/plugins, added by add_package, its secret asked
// by Spaka, its note handed to the agent.

/** The secrets a server module is given, or the environment, where they also are. */
export type Env = Record<string, string | undefined>;

/**
 * "Bonjour, Ana!": the website's greeting, with the word of its secret
 * HELLO_GREETING. A module passes its context's env, or nothing for the
 * environment, where Spaka puts the website's secrets too.
 */
export function greet(name: string, env: Env = process.env): string {
  const word = env.HELLO_GREETING?.trim();
  if (!word)
    throw new Error("The secret HELLO_GREETING is not set: the maker gives it in the website's settings, in Secrets.");
  const who = name.trim() || "visitor";
  return `${word}, ${who}!`;
}
