import { expect, test } from "vitest";
import { greet } from "./index.ts";

test("greets with the word of the website's secret", () => {
  expect(greet("Ana", { HELLO_GREETING: "Bonjour" })).toBe("Bonjour, Ana!");
  expect(greet("  ", { HELLO_GREETING: " Hi " })).toBe("Hi, visitor!");
});

test("says how to give the secret when it is not set", () => {
  expect(() => greet("Ana", {})).toThrow(/HELLO_GREETING is not set/);
});

test("reads the environment when no env is given", () => {
  process.env.HELLO_GREETING = "Salut";
  try {
    expect(greet("Léa")).toBe("Salut, Léa!");
  } finally {
    delete process.env.HELLO_GREETING;
  }
});
