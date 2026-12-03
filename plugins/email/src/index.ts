// Spaka's e-mail plugin (ADR 0020, slice 7 of app-templates-wave-1): a
// website's server modules send e-mail through Resend or Postmark, from the
// address of its setting EMAIL_FROM. In Spaka's preview nothing is sent:
// Spaka keeps each e-mail and shows it in the Content tab (Q660). Its setup,
// the domain in the service and its DNS records, is setup.ts's (Q663).
// It runs in the preview's Node, the Node export and a Cloudflare Worker:
// fetch alone.

/** The secrets and settings a server module is given, or the environment, where they also are. */
export type Env = Record<string, string | undefined>;

export type Mail = {
  /** One address or several. */
  to: string | string[];
  subject: string;
  /** The message as plain text, and/or as HTML: one of them at least. */
  text?: string;
  html?: string;
  /** Where replies go: the visitor's address, for a contact form. */
  replyTo?: string;
  /** Instead of the website's EMAIL_FROM, an address of the same domain. */
  from?: string;
};

export type Sent =
  | { sent: true; id: string; service: "resend" | "postmark" }
  /** In Spaka's preview: kept by Spaka, shown in the Content tab, not sent. */
  | { sent: false; kept: true }
  | { sent: false; reason: string };

/** Where Spaka's preview takes the e-mails instead of sending them (Q660). */
const OUTBOX = Symbol.for("spaka.outbox");

const environment = (): Env => (globalThis as { process?: { env: Env } }).process?.env ?? {};

/**
 * One of its values, or nothing: Spaka's `env` throws when a module reads a
 * secret or a setting with no value, which the optional ones may have.
 */
function read(env: Env, name: string): string | undefined {
  try {
    const value = env[name];
    return typeof value === "string" && value.trim() ? value.trim() : undefined;
  } catch {
    return undefined;
  }
}

/** The sender as the services read it: "True Line <hello@true-line.spaka.app>". */
export function sender(env: Env, from?: string): string | undefined {
  const address = from?.trim() || read(env, "EMAIL_FROM");
  if (!address) return undefined;
  const name = read(env, "EMAIL_FROM_NAME")?.replace(/["<>]/g, "");
  return name && !address.includes("<") ? `${name} <${address}>` : address;
}

const problem = (mail: Mail, to: string[]) =>
  !to.length
    ? "the e-mail has no recipient"
    : !mail.subject?.trim()
      ? "the e-mail has no subject"
      : !mail.text && !mail.html
        ? "the e-mail has neither text nor html"
        : undefined;

/**
 * Sends an e-mail from the website: through Resend when RESEND_API_KEY is
 * given, else Postmark with POSTMARK_SERVER_TOKEN. In a server module, pass
 * the context's `env`. Never throws for the service's refusal: the result
 * says whether it was sent, and why not.
 */
export async function send(mail: Mail, env: Env = environment()): Promise<Sent> {
  const to = (Array.isArray(mail.to) ? mail.to : [mail.to]).map((a) => String(a ?? "").trim()).filter(Boolean);
  const wrong = problem(mail, to);
  if (wrong) return { sent: false, reason: wrong };
  const from = sender(env, mail.from);
  const outbox = (globalThis as Record<symbol, unknown>)[OUTBOX];
  if (typeof outbox === "function") {
    outbox({ from, to, subject: mail.subject, text: mail.text, html: mail.html, replyTo: mail.replyTo });
    console.log(`E-mail kept by Spaka's preview, not sent: "${mail.subject}" to ${to.join(", ")}.`);
    return { sent: false, kept: true };
  }
  if (!from)
    return {
      sent: false,
      reason: "EMAIL_FROM is not set: the maker sets it in the website's settings, on the plugin's page",
    };
  const resendKey = read(env, "RESEND_API_KEY");
  if (resendKey) return resend(resendKey, from, to, mail);
  const postmarkToken = read(env, "POSTMARK_SERVER_TOKEN");
  if (postmarkToken) return postmark(postmarkToken, from, to, mail);
  return {
    sent: false,
    reason:
      "no e-mail service: the maker gives RESEND_API_KEY or POSTMARK_SERVER_TOKEN in the website's settings, on the plugin's page",
  };
}

async function answer(response: Response): Promise<Record<string, unknown>> {
  try {
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function resend(key: string, from: string, to: string[], mail: Mail): Promise<Sent> {
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        from,
        to,
        subject: mail.subject,
        ...(mail.html ? { html: mail.html } : {}),
        ...(mail.text ? { text: mail.text } : {}),
        ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
      }),
    });
    const json = await answer(response);
    if (response.ok && typeof json.id === "string") return { sent: true, id: json.id, service: "resend" };
    return { sent: false, reason: `Resend refused it: ${json.message ?? response.status}` };
  } catch (error) {
    return { sent: false, reason: `Resend did not answer: ${error instanceof Error ? error.message : error}` };
  }
}

async function postmark(token: string, from: string, to: string[], mail: Mail): Promise<Sent> {
  try {
    const response = await fetch("https://api.postmarkapp.com/email", {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "x-postmark-server-token": token,
      },
      body: JSON.stringify({
        From: from,
        To: to.join(", "),
        Subject: mail.subject,
        ...(mail.html ? { HtmlBody: mail.html } : {}),
        ...(mail.text ? { TextBody: mail.text } : {}),
        ...(mail.replyTo ? { ReplyTo: mail.replyTo } : {}),
        MessageStream: "outbound",
      }),
    });
    const json = await answer(response);
    if (response.ok && json.ErrorCode === 0 && typeof json.MessageID === "string")
      return { sent: true, id: json.MessageID, service: "postmark" };
    return { sent: false, reason: `Postmark refused it: ${json.Message ?? response.status}` };
  } catch (error) {
    return { sent: false, reason: `Postmark did not answer: ${error instanceof Error ? error.message : error}` };
  }
}
