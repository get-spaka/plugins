# @get-spaka/hello

Spaka's trial plugin. It exists to try how a plugin is added to a website: use it only when the maker asks to try plugins.

`greet(name, env?)` answers "<word>, <name>!", the word being the website's secret `HELLO_GREETING`, which Spaka asked the maker for when the plugin was added. In a server module, pass the context's `env`:

```ts
import { greet } from "@get-spaka/hello";

export function load({ name }, { env }) {
  return { greeting: greet(String(name ?? ""), env) };
}
```

Without the secret, `greet` throws an error saying how to give it.
