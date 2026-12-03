# Working on Spaka's plugins

- Decisions about plugins are taken in get-spaka/spaka, in `docs/v2.0-decisions.md` (section Plugins) and ADR 0020. A plugin's code cites them.
- A plugin's `spaka` field is read by Spaka's `apps/desktop/src/main/packages/plugins.ts`: `scripts/plugin-field.ts` here follows it, and the two change together.
- A plugin has no dependency unless it cannot do without: each one goes through Spaka's package rules on every website.
- A plugin runs in a website's server modules: in the preview's Node, the Node export and a Cloudflare Worker. It uses `fetch` and web APIs, never Node-only modules.
- The product's English is American, its words those of Spaka's GLOSSARY.md.
- Every change goes through a pull request.
