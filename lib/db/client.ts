import "server-only";

import {Pool} from "@neondatabase/serverless";
import {drizzle} from "drizzle-orm/neon-serverless";

import {databaseEnv} from "@/lib/config/env";
import {databaseConnectionString} from "@/lib/db/connection-string";
import {attachPoolErrorLogger} from "@/lib/db/pool-errors";

// Validated and trimmed without ever echoing the value (see connection-string.ts).
const databaseUrl = databaseConnectionString(databaseEnv().databaseUrl);

/** Server-only Drizzle database client. Never log this client's connection details. */
export const db = drizzle(attachPoolErrorLogger(new Pool({connectionString: databaseUrl})));
