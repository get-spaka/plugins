# Spaka's plugins

The plugins of [Spaka](https://spaka.app): npm packages under `@get-spaka` that bring a website what Spaka's runtime does not, such as sending e-mail. A website's server modules import them like any other package; Spaka recognizes them by the `spaka` field of their `package.json` ([ADR 0020](https://github.com/get-spaka/spaka/blob/main/docs/adr/0020-plugins-are-npm-packages-that-describe-themselves.md)).

| Plugin | What it gives |
|---|---|
| [`@get-spaka/email`](plugins/email) | Sends e-mail from the website's server modules, through Resend or Postmark, from its own domain. |
| [`@get-spaka/hello`](plugins/hello) | Spaka's trial plugin: a greeting with a word kept as a secret. |

## The `spaka` field

```json
"spaka": {
  "gives": "Sends e-mail from the website's server modules.",
  "secrets": [
    {
      "name": "RESEND_API_KEY",
      "purpose": "Resend's API key, to send the website's e-mails.",
      "where": "In Resend: API Keys › Create API key.",
      "optional": true
    },
    {
      "name": "POSTMARK_ACCOUNT_TOKEN",
      "purpose": "Postmark's account token, for Spaka to set up the website's domain in Postmark.",
      "optional": true,
      "server": false
    }
  ],
  "settings": [
    { "name": "EMAIL_FROM", "label": "Sent from", "purpose": "The address the website's e-mails come from.", "default": "hello@{domain}" }
  ],
  "setup": "dist/setup.js",
  "agent": "AGENT.md"
}
```

- `gives`: one sentence, at most 160 characters, shown to the maker in the website's settings.
- `secrets`: what the plugin reads from the website's secrets, at most eight. Each has its `name` (capitals, digits and underscores), its `purpose` and, if useful, `where` the maker finds it. When the agent adds the plugin, Spaka asks the maker for each secret that is not `optional`, in the plugin's own words. The optional ones are told to the agent.
  - A secret with `"server": false` is kept by Spaka for the plugin's setup. It is never given to the website's server modules, nor written by an export.
- `settings`: values that are not secret, at most eight, kept in the website's folder and read by its modules from `env` like the secrets.
  - Each has its `name`, a short `label`, its `purpose` and maybe a `default`.
  - In a default, `{domain}` is the website's published domain.
- `setup`: a module of the package, built into `dist/`, which Spaka runs to show where the plugin stands on its page in the website's settings.
  - It exports `state(ctx)`, which returns `{ rows, records?, recordsToCopy? }`, and `act(action, ctx)`, run by the buttons of its rows.
  - `ctx` holds:
    - the plugin's secrets, those kept from the server too;
    - its settings;
    - the website's domain and host;
    - a store of what the plugin keeps for the website;
    - on Spaka's hosting, `dns`, the DNS records under the website's name.
  - See [`plugins/email/src/setup.ts`](plugins/email/src/setup.ts).
- `agent`: a Markdown file of the package, at most 20 kB: how to use the plugin, which Spaka gives the agent of each website that has it.

Spaka reads the field only for a package under `@get-spaka`. Its rules take such a package whatever its age and downloads, and without the seven days a version otherwise waits, provided the version was published with provenance from this repository.

## Publishing

- One folder per plugin, `plugins/<name>`, published as `@get-spaka/<name>`, in TypeScript built to `dist/`.
- Each change goes through a pull request; the CI runs `pnpm check` (Biome, TypeScript, the tests, and `scripts/check-plugins.ts`, which checks each plugin's name, repository, `spaka` field, licence and CHANGELOG).
- On `main`, [`publish.yml`](.github/workflows/publish.yml) publishes each plugin whose version npm does not have yet, with provenance, through npm's trusted publishing. No token is kept.
- A new plugin is first published once by hand, since npm takes a trusted publisher only for a package that exists: after `npm login`, `./scripts/first-publish.sh <name>` publishes an empty `0.0.0` and makes `publish.yml` its trusted publisher.
- Each version has its line in the plugin's `CHANGELOG.md`, written as Conventional Commits (`feat:`, `fix:`, `docs:`…).

```bash
pnpm install
pnpm check
pnpm build
```
