import { afterEach, expect, test, vi } from "vitest";
import { act, type DnsRecord, domainOf, fullName, type SetupContext, state } from "./setup.ts";

type Call = { method: string; url: string; headers: Record<string, string>; body?: unknown };
const calls: Call[] = [];

/** Resend and Postmark faked as their APIs answer, a domain each kept until verified. */
function services() {
  const resendDomains: Record<string, Record<string, unknown>> = {};
  const postmarkDomains: Record<string, Record<string, unknown>> = {};
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({
      method,
      url: `${url.origin}${url.pathname}`,
      headers: Object.fromEntries(new Headers(init.headers)),
      ...(body ? { body } : {}),
    });
    const json = (status: number, value: unknown) => new Response(JSON.stringify(value), { status });
    if (url.host === "api.resend.com") {
      if (method === "GET" && url.pathname === "/domains")
        return json(200, {
          object: "list",
          data: Object.values(resendDomains).map(({ id, name, status }) => ({ id, name, status })),
        });
      if (method === "POST" && url.pathname === "/domains") {
        const id = `d-${Object.keys(resendDomains).length + 1}`;
        const name = body.name as string;
        const sub = name.split(".").slice(0, -2).join(".");
        resendDomains[id] = {
          object: "domain",
          id,
          name,
          status: "not_started",
          records: [
            {
              record: "SPF",
              name: `send.${sub}`,
              type: "MX",
              value: "feedback-smtp.us-east-1.amazonses.com",
              priority: 10,
            },
            { record: "SPF", name: `send.${sub}`, type: "TXT", value: '"v=spf1 include:amazonses.com ~all"' },
            { record: "DKIM", name: `resend._domainkey.${sub}`, type: "TXT", value: "p=MIGfMA0" },
          ],
        };
        return json(201, resendDomains[id]);
      }
      const one = /^\/domains\/([^/]+)(\/verify)?$/.exec(url.pathname);
      if (one && resendDomains[one[1]!]) {
        if (one[2]) {
          resendDomains[one[1]!]!.status = "verified";
          return json(200, { object: "domain", id: one[1] });
        }
        return json(200, resendDomains[one[1]!]);
      }
      return json(404, { statusCode: 404, message: "Domain not found", name: "not_found" });
    }
    if (url.host === "api.postmarkapp.com") {
      if (method === "GET" && url.pathname === "/domains")
        return json(200, {
          TotalCount: 1,
          Domains: Object.values(postmarkDomains).map(({ ID, Name }) => ({ ID, Name })),
        });
      if (method === "POST" && url.pathname === "/domains") {
        const ID = 7;
        postmarkDomains[ID] = {
          ID,
          Name: body.Name,
          DKIMVerified: false,
          DKIMPendingHost: `20261203pm._domainkey.${body.Name}`,
          DKIMPendingTextValue: "k=rsa;p=MIGf",
          ReturnPathDomain: body.ReturnPathDomain,
          ReturnPathDomainCNAMEValue: "pm.mtasv.net",
          ReturnPathDomainVerified: false,
        };
        return json(200, postmarkDomains[ID]);
      }
      const one = /^\/domains\/(\d+)(\/verifyDkim|\/verifyReturnPath)?$/.exec(url.pathname);
      if (one && postmarkDomains[one[1]!]) {
        if (one[2] === "/verifyDkim") postmarkDomains[one[1]!]!.DKIMVerified = true;
        if (one[2] === "/verifyReturnPath") postmarkDomains[one[1]!]!.ReturnPathDomainVerified = true;
        return json(200, postmarkDomains[one[1]!]);
      }
      return json(422, { ErrorCode: 510, Message: "Domain not found." });
    }
    return json(404, {});
  });
}

/** Spaka's side: its store, and the DNS records under the website's name when it is on Spaka's hosting. */
function context(more: Partial<SetupContext> & { hosted?: boolean } = {}) {
  const store = new Map<string, unknown>();
  const records: DnsRecord[] = [];
  const ctx: SetupContext = {
    secrets: {},
    settings: { EMAIL_FROM: "hello@true-line.spaka.app" },
    site: { domain: "true-line.spaka.app", host: "spaka" },
    store: { get: (key) => store.get(key), set: async (key, value) => void store.set(key, value) },
    ...(more.hosted === false
      ? {}
      : {
          dns: {
            get: async () => records,
            set: async (wanted) => {
              records.splice(0, records.length, ...wanted);
              return records;
            },
          },
        }),
    ...more,
  };
  return { ctx, store, records };
}

afterEach(() => {
  calls.length = 0;
  vi.unstubAllGlobals();
});

test("a record's name in full, whatever the service gave", () => {
  expect(fullName("send.true-line", "true-line.spaka.app")).toBe("send.true-line.spaka.app");
  expect(fullName("resend._domainkey.true-line", "true-line.spaka.app")).toBe("resend._domainkey.true-line.spaka.app");
  expect(fullName("send", "example.com")).toBe("send.example.com");
  expect(fullName("send.mail", "mail.example.co.uk")).toBe("send.mail.example.co.uk");
  expect(fullName("pm-bounces.true-line.spaka.app.", "true-line.spaka.app")).toBe("pm-bounces.true-line.spaka.app");
  expect(domainOf("hello@True-Line.spaka.app")).toBe("true-line.spaka.app");
  expect(domainOf("hello")).toBeUndefined();
  expect(domainOf(undefined)).toBeUndefined();
});

test("without an address or a service, it says what to give", async () => {
  services();
  expect((await state(context({ settings: {} }).ctx)).rows).toEqual([
    expect.objectContaining({ label: "Sent from", state: "missing" }),
  ]);
  expect((await state(context().ctx)).rows).toEqual([
    expect.objectContaining({
      label: "Sent from hello@true-line.spaka.app",
      detail: expect.stringMatching(/Resend API key/),
    }),
  ]);
  // Postmark's server token alone: its account token is needed to set the domain up from here.
  const postmarkOnly = await state(context({ secrets: { POSTMARK_SERVER_TOKEN: "pm" } }).ctx);
  expect(postmarkOnly.rows[1]).toMatchObject({
    state: "missing",
    detail: expect.stringMatching(/POSTMARK_ACCOUNT_TOKEN/),
  });
  expect(calls).toEqual([]);
});

test("Resend on Spaka's hosting: set up, its records set by Spaka under the website's name, verified", async () => {
  services();
  const { ctx, store, records } = context({ secrets: { RESEND_API_KEY: "re_key" } });
  const before = await state(ctx);
  expect(before.rows[1]).toMatchObject({ state: "missing", action: { id: "create", label: "Set it up" } });

  await act("create", ctx);
  expect(store.get("resend")).toEqual({ domain: "true-line.spaka.app", id: "d-1" });
  expect(records).toEqual([
    { type: "MX", name: "send.true-line.spaka.app", content: "feedback-smtp.us-east-1.amazonses.com", priority: 10 },
    { type: "TXT", name: "send.true-line.spaka.app", content: "v=spf1 include:amazonses.com ~all" },
    { type: "TXT", name: "resend._domainkey.true-line.spaka.app", content: "p=MIGfMA0" },
    { type: "TXT", name: "_dmarc.true-line.spaka.app", content: "v=DMARC1; p=none;" },
  ]);
  expect(calls.filter((c) => c.method === "POST").map((c) => c.url)).toEqual([
    "https://api.resend.com/domains",
    "https://api.resend.com/domains/d-1/verify",
  ]);
  expect(calls[0]!.headers.authorization).toBe("Bearer re_key");

  const after = await state(ctx);
  expect(after.rows).toEqual([
    { label: "Sent from hello@true-line.spaka.app", detail: "Through Resend", state: "ready" },
    { label: "The domain true-line.spaka.app in Resend", detail: "Verified by Resend", state: "ready" },
    { label: "Its DNS records", detail: "4 records set by Spaka under true-line.spaka.app", state: "ready" },
  ]);
  expect(after.recordsToCopy).toBe(false);
  expect(after.records).toEqual(records);
});

test("Postmark elsewhere: its domain set up with the account token, its records for the maker to copy", async () => {
  services();
  const { ctx, store } = context({
    hosted: false,
    secrets: { POSTMARK_SERVER_TOKEN: "pm", POSTMARK_ACCOUNT_TOKEN: "pm_account" },
    settings: { EMAIL_FROM: "hello@truelinebikefit.com" },
    site: { domain: "truelinebikefit.com", host: "github" },
  });
  await act("create", ctx);
  expect(store.get("postmark")).toEqual({ domain: "truelinebikefit.com", id: "7" });
  expect(calls.find((c) => c.method === "POST")).toMatchObject({
    url: "https://api.postmarkapp.com/domains",
    headers: { "x-postmark-account-token": "pm_account" },
    body: { Name: "truelinebikefit.com", ReturnPathDomain: "pm-bounces.truelinebikefit.com" },
  });
  const waiting = await state(ctx);
  // The verify calls were made by `create`: the fake verifies at once.
  expect(waiting.rows[1]).toMatchObject({ state: "ready", detail: "Verified by Postmark" });
  expect(waiting.records).toEqual([
    { type: "TXT", name: "20261203pm._domainkey.truelinebikefit.com", content: "k=rsa;p=MIGf" },
    { type: "CNAME", name: "pm-bounces.truelinebikefit.com", content: "pm.mtasv.net" },
    { type: "TXT", name: "_dmarc.truelinebikefit.com", content: "v=DMARC1; p=none;" },
  ]);
});

test("a service that does not answer as expected is a failed row with Try again", async () => {
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ message: "API key is invalid" }), { status: 401 }));
  const { ctx } = context({ secrets: { RESEND_API_KEY: "wrong" } });
  expect((await state(ctx)).rows).toEqual([
    {
      label: "The domain true-line.spaka.app in Resend",
      detail: "Resend did not answer as expected: API key is invalid",
      state: "failed",
      action: { id: "verify", label: "Try again" },
    },
  ]);
});
