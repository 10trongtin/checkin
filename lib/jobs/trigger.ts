import { after } from "next/server";
import { processNextJobs } from "./worker";

/**
 * Triggers non-blocking background job drainage immediately after the HTTP
 * response is flushed (§8.4, §25.8). Safe when called outside a Next.js
 * request lifecycle (e.g., direct Vitest handler tests).
 */
const activeDrainKeys = new Set<string>();

export function triggerBackgroundJobDrain(batchSize = 10, tenantId?: string): void {
  const drainKey = tenantId ?? "__all__";
  try {
    after(async () => {
      if (activeDrainKeys.has(drainKey)) return;
      activeDrainKeys.add(drainKey);
      try {
        for (let i = 0; i < 5; i++) {
          const res = await processNextJobs(batchSize, tenantId);
          if (res.processed < batchSize) break;
        }
      } catch (err) {
        console.error("[triggerBackgroundJobDrain] Job drainage failed:", err);
      } finally {
        activeDrainKeys.delete(drainKey);
      }
    });
  } catch {
    // Outside Next.js request context (e.g. unit tests) — cron/worker covers fallback
  }
}
