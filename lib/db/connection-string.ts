/**
 * Validates DATABASE_URL before any driver sees it, and never echoes the value back.
 *
 * On 2026-12-06 production's DATABASE_URL was set to the bare Neon password instead of a
 * connection URL. pg's URL parser rejected it with a TypeError whose `input` field is the
 * value it was given, and Next logged that error in full on every request, so the new
 * password went to the runtime log on its first use. Checking the shape here first means
 * a misconfigured value fails with a fixed message that contains nothing from the value.
 */
const ACCEPTED_PROTOCOLS = new Set(["postgres:", "postgresql:"]);

export function databaseConnectionString(raw: string | undefined): string {
  // Trimmed: the production value once carried a trailing newline.
  const value = (raw ?? "").trim();
  if (!value) throw new Error("DATABASE_URL_REQUIRED");

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    // Deliberately drop the TypeError: its `input` is the secret.
    throw new Error("DATABASE_URL_INVALID: expected a postgresql:// connection URL");
  }
  if (!ACCEPTED_PROTOCOLS.has(parsed.protocol) || !parsed.hostname) {
    throw new Error("DATABASE_URL_INVALID: expected a postgresql:// connection URL");
  }
  return value;
}
