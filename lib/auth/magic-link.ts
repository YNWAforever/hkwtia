import "server-only";

import {auth} from "@/lib/auth/server";

export type MagicLinkSignIn = (
  input: Readonly<{email: string; callbackURL?: string}>,
) => Promise<Readonly<{data?: unknown; error?: unknown}>>;

/**
 * Neon's compiled server type derives methods from better-auth's client type.
 * With the security-patched better-auth override, that client type drops the
 * magic-link extension even though Neon's runtime endpoint proxy still serves
 * signIn.magicLink. Keep the compatibility cast in one place and fail clearly
 * if the SDK ever stops exposing the endpoint.
 */
export async function sendMagicLink(
  input: Readonly<{email: string; callbackURL?: string}>,
): Promise<Readonly<{data?: unknown; error?: unknown}>> {
  const signIn = (auth as unknown as {signIn?: {magicLink?: MagicLinkSignIn}}).signIn;
  if (typeof signIn?.magicLink !== "function") throw new Error("AUTH_MAGIC_LINK_UNAVAILABLE");
  return signIn.magicLink(input);
}
