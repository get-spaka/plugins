# @get-spaka/email

Spaka's e-mail plugin. A website made with [Spaka](https://spaka.app) sends e-mail from its server modules, through [Resend](https://resend.com) or [Postmark](https://postmarkapp.com), from its own domain.

```ts
import { send } from "@get-spaka/email";

const sent = await send(
  { to: "anne@example.com", subject: "Your fitting", html: "<p>See you Tuesday.</p>" },
  { RESEND_API_KEY: "re_…", EMAIL_FROM: "hello@true-line.spaka.app" },
);
// { sent: true, id: "…", service: "resend" }, or { sent: false, reason: "…" }
```

- **Service:** Resend with `RESEND_API_KEY`, else Postmark with `POSTMARK_SERVER_TOKEN`.
- **Sender:** the address is `EMAIL_FROM`, the name `EMAIL_FROM_NAME`.
- **In Spaka's preview** nothing is sent: Spaka keeps each e-mail and shows it in the Content tab.
- **Setup:** in the website's settings, the plugin's page sets up the address's domain in the service.
  - On Spaka's hosting, Spaka sets the domain's DNS records under the website's name.
  - Elsewhere, the page shows the records to add.
- **Postmark account token:** `POSTMARK_ACCOUNT_TOKEN` is kept by Spaka for the setup and never given to the website's server.

It uses `fetch` alone. It runs in Node and in Cloudflare Workers.
