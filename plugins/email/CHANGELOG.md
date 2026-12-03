# Changelog

## 0.1.0

- feat: `send(mail, env?)` through Resend or Postmark, from the setting `EMAIL_FROM` with the name `EMAIL_FROM_NAME`; kept by Spaka's preview instead of sent.
- feat: its setup, run by Spaka on the plugin's page: the address's domain added to Resend, or to Postmark with the account token Spaka keeps from the website's server, its DNS records set by Spaka on its own hosting or shown to copy, with a DMARC record.
