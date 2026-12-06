/**
 * Neon closes idle pooled connections from its side. pg's Pool then emits "error" on the pool,
 * and with no listener Node treats it as an uncaught exception. Vercel printed that exception
 * whole, including the `client` property the driver attaches, whose config.connectionString
 * carries the production database password (seen in the runtime log on 2026-12-06).
 *
 * The listener keeps the process alive (the pool already discards the dead client) and logs
 * only the error's name, code and message. Never log the error object itself.
 */
export type PoolErrorSource = {
  on(event: "error", listener: (error: Error) => void): unknown;
};

type ErrorLogger = (message: string) => void;

const CONNECTION_STRING = /postgres(?:ql)?:\/\/[^\s"'`]+/gi;

export function describePoolError(error: unknown): string {
  const record = (typeof error === "object" && error !== null ? error : {}) as {
    name?: unknown;
    code?: unknown;
    message?: unknown;
  };
  const name = typeof record.name === "string" ? record.name : "Error";
  const code = typeof record.code === "string" ? ` ${record.code}` : "";
  const message = typeof record.message === "string" ? record.message : String(error);
  return `${name}${code}: ${message}`
    .replace(CONNECTION_STRING, "postgresql://[redacted]")
    .replace(/\s+/g, " ")
    .trim();
}

export function attachPoolErrorLogger<TPool extends PoolErrorSource>(
  pool: TPool,
  log: ErrorLogger = (message) => console.error(message),
): TPool {
  pool.on("error", (error) => {
    log(`[db] idle pooled connection failed: ${describePoolError(error)}`);
  });
  return pool;
}
