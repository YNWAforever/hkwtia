import {EventEmitter} from "node:events";
import {readFileSync} from "node:fs";
import {describe, expect, it, vi} from "vitest";

import {attachPoolErrorLogger, describePoolError} from "@/lib/db/pool-errors";

// The 2026-12-06 runtime log printed an idle-connection error whole, including the driver's
// client.config.connectionString with the production password. These pin the listener that
// replaces that uncaught exception with a one-line, credential-free message.
const secretUrl = "postgresql://neondb_owner:npg_SECRET@ep-example-pooler.neon.tech/neondb?sslmode=require\n";

function idleClientError() {
  return Object.assign(new Error("Connection terminated unexpectedly"), {
    client: {config: {connectionString: secretUrl}},
  });
}

describe("database pool error logging", () => {
  it("handles the pool error event so it is never an uncaught exception", () => {
    const pool = new EventEmitter();
    const log = vi.fn();
    attachPoolErrorLogger(pool, log);

    // An EventEmitter "error" with no listener throws; with the listener it must not.
    expect(() => pool.emit("error", idleClientError())).not.toThrow();
    expect(log).toHaveBeenCalledWith("[db] idle pooled connection failed: Error: Connection terminated unexpectedly");
  });

  it("never includes the connection string, even when the message itself carries one", () => {
    const leaky = Object.assign(new Error(`cannot reach ${secretUrl}`), {code: "ECONNRESET"});
    const text = describePoolError(leaky);
    expect(text).toBe("Error ECONNRESET: cannot reach postgresql://[redacted]");
    expect(text).not.toContain("npg_SECRET");
    expect(describePoolError(idleClientError())).not.toContain("npg_SECRET");
  });

  it("is attached to every pool the app creates", () => {
    for (const file of ["lib/db/client.ts", "lib/db/repos/kb-documents.ts"]) {
      const source = readFileSync(file, "utf8");
      const pools = source.match(/new Pool\(/g)?.length ?? 0;
      const guarded = source.match(/attachPoolErrorLogger\(new Pool\(/g)?.length ?? 0;
      expect(guarded, file).toBe(pools);
    }
  });
});
