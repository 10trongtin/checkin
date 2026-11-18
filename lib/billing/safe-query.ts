/**
 * Executes a Drizzle query inside a real Promise/try-catch wrapper so missing/mocked
 * optional Phase 2 tables gracefully return fallback without chaining `.catch()` on
 * PromiseLike query builders.
 */
export async function safeDbQuery<T>(query: PromiseLike<T>, fallback: T): Promise<T> {
  try {
    return await query;
  } catch {
    return fallback;
  }
}
