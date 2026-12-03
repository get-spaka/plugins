import { afterEach, expect, test, vi } from "vitest";
import { send, sender } from "./index.ts";

type Call = { url: string; headers: Record<string, string>; body: Record<string, unknown> };
const calls: Call[] = [];
const OUTBOX = Symbol.for("spaka.outbox");

/** The services faked: each answers what `reply` gives for the call. */
function services(reply: (call: Call) => { status: number; json: unknown }) {
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    const call = {
      url: String(input),
      headers: Object.fromEntries(new Headers(init.headers)),
      body: JSON.parse(String(init.body)),
    };
    calls.push(call);
    const { status, json } = reply(call);
    return new Response(JSON.stringify(json), { status });
  });
}

afterEach(() => {
  calls.length = 0;
  vi.unstubAllGlobals();
  delete (globalThis as Record<symbol, unknown>)[OUTBOX];
});

const mail = { to: "anne@example.com", subject: "Your fitting", html: "<p>Tuesday</p>", replyTo: "studio@x.com" };

test("through Resend when its key is given, from the website's address and name", async () => {
  services(() => ({ status: 200, json: { id: "re_1" } }));
  const env = {
    RESEND_API_KEY: "re_key",
    POSTMARK_SERVER_TOKEN: "pm",
    EMAIL_FROM: "hello@x.spaka.app",
    EMAIL_FROM_NAME: "True Line",
  };
  expect(await send(mail, env)).toEqual({ sent: true, id: "re_1", service: "resend" });
  expect(calls).toEqual([
    {
      url: "https://api.resend.com/emails",
      headers: { authorization: "Bearer re_key", "content-type": "application/json" },
      body: {
        from: "True Line <hello@x.spaka.app>",
        to: ["anne@example.com"],
        subject: "Your fitting",
        html: "<p>Tuesday</p>",
        reply_to: "studio@x.com",
      },
    },
  ]);
});

test("through Postmark with its server token, its refusal said, never thrown", async () => {
  services((call) =>
    call.body.Subject === "Refused"
      ? { status: 422, json: { ErrorCode: 300, Message: "Invalid 'From' address." } }
      : { status: 200, json: { ErrorCode: 0, MessageID: "pm-1" } },
  );
  const env = { POSTMARK_SERVER_TOKEN: "pm_token", EMAIL_FROM: "hello@x.spaka.app" };
  expect(await send({ to: ["a@x.com", "b@x.com"], subject: "Hi", text: "Hello" }, env)).toEqual({
    sent: true,
    id: "pm-1",
    service: "postmark",
  });
  expect(calls[0]).toMatchObject({
    url: "https://api.postmarkapp.com/email",
    headers: { "x-postmark-server-token": "pm_token" },
    body: {
      From: "hello@x.spaka.app",
      To: "a@x.com, b@x.com",
      Subject: "Hi",
      TextBody: "Hello",
      MessageStream: "outbound",
    },
  });
  expect(await send({ to: "a@x.com", subject: "Refused", text: "x" }, env)).toEqual({
    sent: false,
    reason: "Postmark refused it: Invalid 'From' address.",
  });
});

test("in Spaka's preview, kept by Spaka and said, nothing sent (Q660)", async () => {
  services(() => ({ status: 500, json: {} }));
  const kept: unknown[] = [];
  (globalThis as Record<symbol, unknown>)[OUTBOX] = (m: unknown) => kept.push(m);
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  expect(await send(mail, { RESEND_API_KEY: "re_key", EMAIL_FROM: "hello@x.spaka.app" })).toEqual({
    sent: false,
    kept: true,
  });
  expect(kept).toEqual([
    {
      from: "hello@x.spaka.app",
      to: ["anne@example.com"],
      subject: "Your fitting",
      text: undefined,
      html: "<p>Tuesday</p>",
      replyTo: "studio@x.com",
    },
  ]);
  expect(log).toHaveBeenCalledWith(`E-mail kept by Spaka's preview, not sent: "Your fitting" to anne@example.com.`);
  expect(calls).toEqual([]);
  log.mockRestore();
});

test("says what is missing: a recipient, a subject, a message, the address, a service", async () => {
  services(() => ({ status: 500, json: {} }));
  const env = { RESEND_API_KEY: "k", EMAIL_FROM: "hello@x.spaka.app" };
  expect(await send({ to: " ", subject: "S", text: "t" }, env)).toEqual({
    sent: false,
    reason: "the e-mail has no recipient",
  });
  expect(await send({ to: "a@x.com", subject: "", text: "t" }, env)).toEqual({
    sent: false,
    reason: "the e-mail has no subject",
  });
  expect(await send({ to: "a@x.com", subject: "S" }, env)).toEqual({
    sent: false,
    reason: "the e-mail has neither text nor html",
  });
  expect(await send({ to: "a@x.com", subject: "S", text: "t" }, { RESEND_API_KEY: "k" })).toMatchObject({
    reason: expect.stringMatching(/^EMAIL_FROM is not set/),
  });
  expect(await send({ to: "a@x.com", subject: "S", text: "t" }, { EMAIL_FROM: "a@x.com" })).toMatchObject({
    reason: expect.stringMatching(/^no e-mail service/),
  });
  expect(calls).toEqual([]);
});

test("Spaka's env, which throws on a name with no value: the optional ones read as missing", async () => {
  services(() => ({ status: 200, json: { ErrorCode: 0, MessageID: "pm-2" } }));
  // As Spaka's runtime gives it to modules (secretsEnv): reading an unset name throws.
  const strict = (values: Record<string, string>) =>
    new Proxy(values, {
      get: (target, name) => {
        if (typeof name === "string" && /^[A-Z][A-Z0-9_]*$/.test(name) && !target[name])
          throw new Error(`the secret ${name} is not set`);
        return Reflect.get(target, name);
      },
    });
  const env = strict({ POSTMARK_SERVER_TOKEN: "pm_token", EMAIL_FROM: "hello@x.spaka.app", RESEND_API_KEY: "" });
  expect(await send({ to: "a@x.com", subject: "Hi", text: "Hello" }, env)).toEqual({
    sent: true,
    id: "pm-2",
    service: "postmark",
  });
  expect(calls[0]!.body.From).toBe("hello@x.spaka.app");
  // In the preview before the address is set: kept all the same.
  const kept: unknown[] = [];
  (globalThis as Record<symbol, unknown>)[OUTBOX] = (m: unknown) => kept.push(m);
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  expect(await send({ to: "a@x.com", subject: "Hi", text: "Hello" }, strict({}))).toEqual({ sent: false, kept: true });
  expect(kept).toEqual([expect.objectContaining({ from: undefined, to: ["a@x.com"] })]);
  log.mockRestore();
});

test("the sender: the name beside the address, quotes and brackets left out", () => {
  expect(sender({ EMAIL_FROM: "hello@x.com" })).toBe("hello@x.com");
  expect(sender({ EMAIL_FROM: "hello@x.com", EMAIL_FROM_NAME: ' "Studio" <x> ' })).toBe("Studio x <hello@x.com>");
  expect(sender({ EMAIL_FROM: "hello@x.com", EMAIL_FROM_NAME: "Studio" }, "Other <o@x.com>")).toBe("Other <o@x.com>");
  expect(sender({})).toBeUndefined();
});
