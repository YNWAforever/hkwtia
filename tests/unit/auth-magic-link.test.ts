import {describe, expect, it} from "vitest";

describe("Neon Auth magic-link runtime surface", () => {
  it("exposes signIn.magicLink on the real SDK server client", async () => {
    const {createAuthServer} = await import("@neondatabase/auth/server");
    const auth = createAuthServer({
      baseUrl: "https://auth.example.test",
      cookieSecret: "x".repeat(40),
      context: () => ({
        getCookies: () => "",
        setCookie: () => undefined,
        getHeader: () => null,
        getOrigin: () => "https://hkwtia.example",
        getFramework: () => "test",
      }),
    });
    const signIn = (auth as unknown as {signIn?: {magicLink?: unknown}}).signIn;

    expect(typeof signIn?.magicLink).toBe("function");
  });
});
