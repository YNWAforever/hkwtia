import "server-only";

import {Pool} from "@neondatabase/serverless";
import {drizzle} from "drizzle-orm/neon-serverless";

import {databaseEnv} from "@/lib/config/env";
import {attachPoolErrorLogger} from "@/lib/db/pool-errors";

// Trimmed: the production value carried a trailing newline (visible in the 2026-12-06 log).
const databaseUrl = databaseEnv().databaseUrl.trim();

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required to initialize the database client.");
}

/** Server-only Drizzle database client. Never log this client's connection details. */
export const db = drizzle(attachPoolErrorLogger(new Pool({connectionString: databaseUrl})));
