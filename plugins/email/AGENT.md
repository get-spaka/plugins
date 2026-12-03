# @get-spaka/email

Sends e-mail from the website's server modules: a booking's confirmation, a contact form's message to the maker, a reminder sent by a scheduled task. Through Resend or Postmark, from the website's own address.

```ts
import { send } from "@get-spaka/email";

export async function action(fields, { env }) {
  const sent = await send(
    {
      to: fields.email,
      subject: "Your fitting on Tuesday at 10:00",
      html: "<p>See you Tuesday.</p>",
      text: "See you Tuesday.",
      replyTo: "studio@example.com",
    },
    env,
  );
  if (!sent.sent && !("kept" in sent)) console.error(sent.reason);
  return { booked: true };
}
```

- `send(mail, env)`: `mail` is `{ to, subject, text?, html?, replyTo?, from? }`, `to` one address or a list, with a text or an HTML at least. Pass the context's `env`.
- It answers `{ sent: true, id, service }`, or `{ sent: false, reason }` without throwing: check `sent` where it matters, and never show the reason to visitors.
- **In Spaka's preview nothing is sent**: Spaka keeps each e-mail and the maker reads it in the Content tab, under E-mails. `send` answers `{ sent: false, kept: true }` and prints a line saying so. Do not ask the maker for keys to try a form: the preview shows the e-mail as it would be read.
- The address it comes from is the setting `EMAIL_FROM` (by default hello@ the website's domain), with the name `EMAIL_FROM_NAME` beside it. The maker changes both on the plugin's page, in the website's settings. Never hard-code an address of another domain in `from`: the services refuse it.
- The service: Resend when `RESEND_API_KEY` is given, else Postmark with `POSTMARK_SERVER_TOKEN`. When the maker wants e-mail sent from the published website, ask which service they use or prefer, then ask for its key with `ask_secret`. Resend's key needs full access, so that Spaka can set up the domain. For Postmark, Spaka also uses `POSTMARK_ACCOUNT_TOKEN`, which it keeps for the setup and never gives to the modules.
- The domain is set up on the plugin's page, in the website's settings, under Plugins: Spaka adds it to the service and, on Spaka's hosting, sets its DNS records itself. Elsewhere the page shows the records to add. Tell the maker to go there once a key is given.
