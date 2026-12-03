# @get-spaka/hello

Spaka's trial plugin. A website made with [Spaka](https://spaka.app) greets its visitors with a word the maker chooses, kept as the website's secret `HELLO_GREETING`. It exists to try the whole way a plugin goes: published with provenance from [get-spaka/plugins](https://github.com/get-spaka/plugins), added by Spaka's agent, its secret asked by Spaka, its note handed to the agent.

```ts
import { greet } from "@get-spaka/hello";

greet("Ana", { HELLO_GREETING: "Bonjour" }); // "Bonjour, Ana!"
```

Without an `env`, `greet` reads the environment, where Spaka also puts the website's secrets.
