import {readdirSync, readFileSync} from "node:fs";
import {join} from "node:path";
import {describe, expect, it} from "vitest";

import {databaseConnectionString} from "@/lib/db/connection-string";

// On 2026-12-06 DATABASE_URL held the bare password; pg's "Invalid URL" TypeError carried it in
// `input` and Next logged it on every request. These pin a guard that fails with a fixed message.
const secret = "npg_EXAMPLEsecret42";

function messageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    const record = error as {message?: string; input?: unknown; cause?: unknown};
    return JSON.stringify({message: record.message, input: record.input, cause: String(record.cause ?? "")});
  }
  throw new Error("expected the guard to throw");
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, {withFileTypes: true}).flatMap((entry) => {
    const path = join(directory, entry.name).split("\\").join("/");
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe("DATABASE_URL guard", () => {
  it("accepts postgres connection URLs and trims surrounding whitespace", () => {
    const url = "postgresql://neondb_owner:pw@ep-example-pooler.neon.tech/neondb?sslmode=require";
    expect(databaseConnectionString(`${url}\n`)).toBe(url);
    expect(databaseConnectionString("postgres://u:p@localhost:5432/db")).toBe("postgres://u:p@localhost:5432/db");
  });

  it("refuses an empty value", () => {
    expect(() => databaseConnectionString(undefined)).toThrow("DATABASE_URL_REQUIRED");
    expect(() => databaseConnectionString("  \n")).toThrow("DATABASE_URL_REQUIRED");
  });

  it("refuses values that are not postgres URLs without echoing any of them", () => {
    const hostile = [
      secret, // the 2026-12-06 incident: the bare password
      `${secret}\n`,
      `neondb_owner:${secret}@ep-example.neon.tech/neondb`, // scheme missing
      `https://neondb_owner:${secret}@ep-example.neon.tech/neondb`, // wrong scheme
      `postgresql://:${secret}@/neondb`, // no host
    ];
    for (const value of hostile) {
      const text = messageOf(() => databaseConnectionString(value));
      expect(text, value).toContain("DATABASE_URL_INVALID");
      expect(text, value).not.toContain(secret);
    }
  });

  it("guards every pool the deployed app creates", () => {
    const withPools = ["app", "lib"]
      .flatMap((root) => sourceFiles(root))
      .map((file) => ({file, source: readFileSync(file, "utf8")}))
      .filter(({source}) => /\bnew\s+Pool\s*\(/.test(source));

    // Two today; a broken walk would find none and pass vacuously.
    expect(withPools.map(({file}) => file)).toEqual(
      expect.arrayContaining(["lib/db/client.ts", "lib/db/repos/kb-documents.ts"]),
    );
    const unguarded = withPools
      .filter(({source}) => !/databaseConnectionString\(/.test(source))
      .map(({file}) => file);
    expect(unguarded, "pass DATABASE_URL through databaseConnectionString()").toEqual([]);
  });
});
