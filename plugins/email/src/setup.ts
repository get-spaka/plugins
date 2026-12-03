// The e-mail plugin's setup (Q663), which Spaka runs when the maker opens
// the plugin's page in the website's settings: where sending stands, read
// from the service, and the actions that set it up. The domain of the
// address EMAIL_FROM is added to Resend, or to Postmark with the account
// token Spaka keeps from the website's server (Q662); its DNS records (SPF,
// return path, DKIM, and a DMARC record of our own) are set by Spaka under
// the website's name on Spaka's hosting (Q665), or shown for the maker to
// add at their DNS provider. Run in Spaka's Node: fetch alone.

export type Kind = "ready" | "waiting" | "missing" | "failed";
export type Row = { label: string; detail?: string; state?: Kind; action?: { id: string; label: string } };
export type DnsRecord = { type: "TXT" | "CNAME" | "MX"; name: string; content: string; priority?: number };
export type SetupState = { rows: Row[]; records?: DnsRecord[]; recordsToCopy?: boolean };

/** What Spaka gives the setup (apps/desktop/src/main/packages/plugin-setup.ts in get-spaka/spaka). */
export type SetupContext = {
  secrets: Record<string, string | undefined>;
  settings: Record<string, string | undefined>;
  site: { domain?: string; host?: string };
  store: { get(key: string): unknown; set(key: string, value: unknown): Promise<void> };
  /** The DNS records under the website's name, on Spaka's hosting alone; names in full. */
  dns?: { set(records: DnsRecord[]): Promise<unknown>; get(): Promise<DnsRecord[]> };
};

/** The domain as the service has it: its id, where it stands, and the records it needs. */
type Found = { id: string; state: Kind; detail: string; records: DnsRecord[] };
type Service = {
  name: "Resend" | "Postmark";
  key: "resend" | "postmark";
  find(domain: string, id?: string): Promise<Found | undefined>;
  create(domain: string): Promise<Found>;
  verify(found: Found, domain: string): Promise<Found>;
};

/** The domain of an address: hello@true-line.spaka.app is true-line.spaka.app. */
export function domainOf(address: string | undefined): string | undefined {
  const domain = address?.trim().split("@").at(-1)?.toLowerCase().replace(/>$/, "");
  return address?.includes("@") && domain && /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(domain) ? domain : undefined;
}

/**
 * A record's name in full. Resend gives it relative to the registrable
 * domain (send.true-line for true-line.spaka.app), Postmark in full: a name
 * ending with the labels before the registrable domain takes that domain,
 * any other the domain itself.
 */
export function fullName(name: string, domain: string): string {
  const clean = name.trim().toLowerCase().replace(/\.$/, "");
  if (clean === domain || clean.endsWith(`.${domain}`)) return clean;
  const labels = domain.split(".");
  for (let n = 1; n < labels.length; n++) {
    const before = labels.slice(0, labels.length - n).join(".");
    if (clean === before || clean.endsWith(`.${before}`)) return `${clean}.${labels.slice(-n).join(".")}`;
  }
  return `${clean}.${domain}`;
}

const dmarc = (domain: string): DnsRecord => ({ type: "TXT", name: `_dmarc.${domain}`, content: "v=DMARC1; p=none;" });
const unquote = (value: string) => value.trim().replace(/^"(.*)"$/, "$1");
const same = (a: DnsRecord, b: DnsRecord) =>
  a.type === b.type && a.name === b.name && a.content.toLowerCase() === b.content.toLowerCase();

async function call(base: string, headers: Record<string, string>, method: string, path: string, body?: unknown) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { accept: "application/json", ...(body ? { "content-type": "application/json" } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const error = new Error(String(json.message ?? json.Message ?? `it answered ${response.status}`));
    (error as Error & { status?: number }).status = response.status;
    throw error;
  }
  return json;
}

const missing = (error: unknown) => (error as { status?: number }).status === 404;

/** Resend: its domains API, the key the one modules send with. */
export function resend(key: string): Service {
  const api = (method: string, path: string, body?: unknown) =>
    call("https://api.resend.com", { authorization: `Bearer ${key}` }, method, path, body);
  const read = (json: Record<string, unknown>, domain: string): Found => {
    const status = String(json.status ?? "");
    const records = (Array.isArray(json.records) ? json.records : []).flatMap((r: Record<string, unknown>) =>
      typeof r.name === "string" && typeof r.value === "string" && ["TXT", "CNAME", "MX"].includes(String(r.type))
        ? [
            {
              type: r.type as DnsRecord["type"],
              name: fullName(r.name, domain),
              content: unquote(r.value),
              ...(typeof r.priority === "number" ? { priority: r.priority } : {}),
            },
          ]
        : [],
    );
    return {
      id: String(json.id),
      state: status === "verified" ? "ready" : status === "failed" ? "failed" : "waiting",
      detail:
        status === "verified"
          ? "Verified by Resend"
          : status === "failed"
            ? "Resend could not find its DNS records"
            : "Resend is waiting to find its DNS records",
      records: [...records, dmarc(domain)],
    };
  };
  const get = async (id: string, domain: string) => read(await api("GET", `/domains/${id}`), domain);
  return {
    name: "Resend",
    key: "resend",
    async find(domain, id) {
      if (id) {
        try {
          return await get(id, domain);
        } catch (error) {
          if (!missing(error)) throw error;
        }
      }
      const list = await api("GET", "/domains");
      const found = (Array.isArray(list.data) ? list.data : []).find(
        (d: Record<string, unknown>) => d.name === domain,
      ) as Record<string, unknown> | undefined;
      return found ? get(String(found.id), domain) : undefined;
    },
    create: async (domain) => read(await api("POST", "/domains", { name: domain }), domain),
    async verify(found, domain) {
      await api("POST", `/domains/${found.id}/verify`);
      return get(found.id, domain);
    },
  };
}

/** Postmark: its domains API, with the account token Spaka keeps from the website's server. */
export function postmark(accountToken: string): Service {
  const api = (method: string, path: string, body?: unknown) =>
    call("https://api.postmarkapp.com", { "x-postmark-account-token": accountToken }, method, path, body);
  const read = (json: Record<string, unknown>, domain: string): Found => {
    const dkimHost = String(json.DKIMPendingHost || json.DKIMHost || "");
    const dkimValue = String(json.DKIMPendingTextValue || json.DKIMTextValue || "");
    const returnPath = String(json.ReturnPathDomain || "");
    const records: DnsRecord[] = [
      ...(dkimHost && dkimValue
        ? [{ type: "TXT" as const, name: fullName(dkimHost, domain), content: dkimValue }]
        : []),
      ...(returnPath
        ? [
            {
              type: "CNAME" as const,
              name: fullName(returnPath, domain),
              content: String(json.ReturnPathDomainCNAMEValue || "pm.mtasv.net"),
            },
          ]
        : []),
      dmarc(domain),
    ];
    const ready = json.DKIMVerified === true && json.ReturnPathDomainVerified === true;
    return {
      id: String(json.ID),
      state: ready ? "ready" : "waiting",
      detail: ready
        ? "Verified by Postmark"
        : `Postmark is waiting to find ${json.DKIMVerified === true ? "its return path" : "its DKIM record"}`,
      records,
    };
  };
  const get = async (id: string, domain: string) => read(await api("GET", `/domains/${id}`), domain);
  return {
    name: "Postmark",
    key: "postmark",
    async find(domain, id) {
      if (id) {
        try {
          return await get(id, domain);
        } catch (error) {
          if (!missing(error)) throw error;
        }
      }
      const list = await api("GET", "/domains?count=500&offset=0");
      const found = (Array.isArray(list.Domains) ? list.Domains : []).find(
        (d: Record<string, unknown>) => String(d.Name).toLowerCase() === domain,
      ) as Record<string, unknown> | undefined;
      return found ? get(String(found.ID), domain) : undefined;
    },
    create: async (domain) =>
      read(await api("POST", "/domains", { Name: domain, ReturnPathDomain: `pm-bounces.${domain}` }), domain),
    async verify(found, domain) {
      await api("PUT", `/domains/${found.id}/verifyDkim`);
      await api("PUT", `/domains/${found.id}/verifyReturnPath`);
      return get(found.id, domain);
    },
  };
}

/** What the setup works with: the address, its domain, the service, and whether Spaka sets the records. */
function situation(ctx: SetupContext) {
  const from = ctx.settings.EMAIL_FROM?.trim();
  const domain = domainOf(from);
  const service = ctx.secrets.RESEND_API_KEY
    ? resend(ctx.secrets.RESEND_API_KEY)
    : ctx.secrets.POSTMARK_SERVER_TOKEN && ctx.secrets.POSTMARK_ACCOUNT_TOKEN
      ? postmark(ctx.secrets.POSTMARK_ACCOUNT_TOKEN)
      : undefined;
  // Spaka sets records under the website's name alone (Q665).
  const site = ctx.site.domain;
  const bySpaka = !!ctx.dns && !!domain && !!site && (domain === site || domain.endsWith(`.${site}`));
  return { from, domain, service, bySpaka };
}

const stored = (ctx: SetupContext, service: Service, domain: string) => {
  const kept = ctx.store.get(service.key) as { domain?: string; id?: string } | undefined;
  return kept?.domain === domain ? kept.id : undefined;
};

export async function state(ctx: SetupContext): Promise<SetupState> {
  const { from, domain, service, bySpaka } = situation(ctx);
  if (!from || !domain)
    return {
      rows: [
        {
          label: "Sent from",
          detail: from
            ? `${from} is not an address: set it in Settings above`
            : "Set the address in Settings above, or publish the website: it will be hello@ its domain",
          state: "missing",
        },
      ],
    };
  if (!ctx.secrets.RESEND_API_KEY && !ctx.secrets.POSTMARK_SERVER_TOKEN)
    return {
      rows: [
        {
          label: `Sent from ${from}`,
          detail: "Give a Resend API key, or a Postmark server token, in Secrets above",
          state: "missing",
        },
      ],
    };
  if (!service)
    return {
      rows: [
        { label: `Sent from ${from}`, detail: "Through Postmark", state: "waiting" },
        {
          label: `The domain ${domain} in Postmark`,
          detail:
            "Give POSTMARK_ACCOUNT_TOKEN in Secrets above, kept by Spaka, to set it up from here; or add it in Postmark yourself, under Sender signatures",
          state: "missing",
        },
      ],
    };
  let found: Found | undefined;
  try {
    found = await service.find(domain, stored(ctx, service, domain));
  } catch (error) {
    return {
      rows: [
        {
          label: `The domain ${domain} in ${service.name}`,
          detail: `${service.name} did not answer as expected: ${error instanceof Error ? error.message : error}`,
          state: "failed",
          action: { id: "verify", label: "Try again" },
        },
      ],
    };
  }
  if (!found)
    return {
      rows: [
        { label: `Sent from ${from}`, detail: `Through ${service.name}`, state: "waiting" },
        {
          label: `The domain ${domain} in ${service.name}`,
          detail: bySpaka
            ? `Not set up yet: Spaka adds it to ${service.name} and sets its DNS records under ${domain}`
            : `Not set up yet: Spaka adds it to ${service.name}, then shows the DNS records to add`,
          state: "missing",
          action: { id: "create", label: "Set it up" },
        },
      ],
    };
  await ctx.store.set(service.key, { domain, id: found.id });
  const rows: Row[] = [
    {
      label: `Sent from ${from}`,
      detail: `Through ${service.name}`,
      state: found.state === "ready" ? "ready" : "waiting",
    },
    {
      label: `The domain ${domain} in ${service.name}`,
      detail: found.detail,
      state: found.state,
      ...(found.state === "ready"
        ? {}
        : { action: { id: "verify", label: found.state === "failed" ? "Try again" : "Check again" } }),
    },
  ];
  if (bySpaka && ctx.dns) {
    const set = await ctx.dns.get();
    const all = found.records.every((r) => set.some((s) => same(r, s)));
    rows.push({
      label: "Its DNS records",
      detail: all
        ? `${found.records.length} records set by Spaka under ${domain}`
        : `Spaka sets them under ${domain} when you set it up or check again`,
      state: all ? "ready" : "waiting",
    });
  } else
    rows.push({
      label: "Its DNS records",
      detail: "Add them at the domain's DNS provider, then check again",
      state: found.state === "ready" ? "ready" : "waiting",
    });
  return { rows, records: found.records, recordsToCopy: !bySpaka && found.state !== "ready" };
}

export async function act(action: string, ctx: SetupContext): Promise<void> {
  const { domain, service, bySpaka } = situation(ctx);
  if (!domain || !service) return;
  if (action === "create") {
    const found = (await service.find(domain, stored(ctx, service, domain))) ?? (await service.create(domain));
    await ctx.store.set(service.key, { domain, id: found.id });
    if (bySpaka) await ctx.dns?.set(found.records);
    if (found.state !== "ready") await service.verify(found, domain);
    return;
  }
  if (action === "verify") {
    const found = await service.find(domain, stored(ctx, service, domain));
    if (!found) return;
    if (bySpaka) await ctx.dns?.set(found.records);
    await service.verify(found, domain);
  }
}
