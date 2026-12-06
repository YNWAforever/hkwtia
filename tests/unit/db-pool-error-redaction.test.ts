import {EventEmitter} from "node:events";
import {readdirSync, readFileSync} from "node:fs";
import {join} from "node:path";
import {describe, expect, it, vi} from "vitest";

import {attachPoolErrorLogger, describePoolError} from "@/lib/db/pool-errors";

// The 2026-12-06 runtime log printed an idle-connection error whole, including the driver's
// client.config.connectionString with the production password. These pin the listener that
// replaces that uncaught exception with a one-line, credential-free message.
const secretUrl = "postgresql://neondb_owner:npg_SECRET@ep-example-pooler.neon.tech/neondb?sslmode=require\n";

const POOL = /\bnew\s+Pool\s*\(/g;
const GUARDED_POOL = /attachPoolErrorLogger\(\s*new\s+Pool\s*\(/g;

function poolCount(source: string): number {
  return source.match(POOL)?.length ?? 0;
}

function unguardedPoolCount(source: string): number {
  return poolCount(source) - (source.match(GUARDED_POOL)?.length ?? 0);
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, {withFileTypes: true}).flatMap((entry) => {
    const path = join(directory, entry.name).split("\\").join("/");
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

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

  it("detects the shapes it is meant to catch", () => {
    // Hostile: a bare pool, with or without spacing, or a bare pool beside a wrapped one.
    expect(unguardedPoolCount("const pool = new Pool({connectionString});")).toBe(1);
    expect(unguardedPoolCount("drizzle(new Pool ({connectionString: url}))")).toBe(1);
    expect(unguardedPoolCount("new Pool(config)\nnew Pool(other)")).toBe(2);
    expect(unguardedPoolCount("attachPoolErrorLogger(new Pool(a)); const b = new Pool(b);")).toBe(1);
    // Safe: every construction is passed straight to the listener.
    expect(unguardedPoolCount("drizzle(attachPoolErrorLogger(new Pool({connectionString})))")).toBe(0);
    expect(unguardedPoolCount("attachPoolErrorLogger(\n  new Pool({connectionString}),\n)")).toBe(0);
    expect(poolCount("attachPoolErrorLogger(new Pool(a)); new Pool(b)")).toBe(2);
  });

  it("is attached to every pool the deployed app creates", () => {
    // app/ and lib/ are what Vercel runs; scripts/ are one-shot CLIs that end their own pools.
    const withPools = ["app", "lib"]
      .flatMap((root) => sourceFiles(root))
      .map((file) => ({file, source: readFileSync(file, "utf8")}))
      .filter(({source}) => poolCount(source) > 0);

    // Two today; a broken walk would find none and pass vacuously.
    expect(withPools.length).toBeGreaterThanOrEqual(2);
    expect(withPools.map(({file}) => file)).toEqual(
      expect.arrayContaining(["lib/db/client.ts", "lib/db/repos/kb-documents.ts"]),
    );
    const unguarded = withPools
      .filter(({source}) => unguardedPoolCount(source) > 0)
      .map(({file}) => file);
    expect(unguarded, "wrap each new Pool(...) in attachPoolErrorLogger(...)").toEqual([]);
  });
});
