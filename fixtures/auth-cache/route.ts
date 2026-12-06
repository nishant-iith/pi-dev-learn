import { lookupSession } from "./service.ts";
import type { Cache, Database } from "./service.ts";

// Framework-free teaching example; not production authentication middleware.
export async function handleProfile(token: string | undefined, cache: Cache, database: Database) {
  if (!token) return { status: 401, body: "Missing session" };
  const session = await lookupSession(token, cache, database);
  return session === null ? { status: 401, body: "Unknown session" } : { status: 200, body: session };
}
