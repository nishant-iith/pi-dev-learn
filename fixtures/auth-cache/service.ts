// Synthetic teaching fixture. No dependencies, live Redis or network access.
export interface Cache {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}
export interface Database {
  findSession(token: string): Promise<string | null>;
}
export async function lookupSession(token: string, cache: Cache, database: Database): Promise<string | null> {
  const key = `session:${token}`;
  const cached = await cache.get(key);
  if (cached !== null) return cached;
  const session = await database.findSession(token);
  if (session !== null) await cache.set(key, session);
  return session;
}
