/**
 * Billing feature flag (§0.5, §14).
 * When false (default in Phase 1 / pre-launch), the platform behaves identically to Phase 1:
 * no public pricing/trial signup pages, all tenants treated as MANUAL, billing crons no-op.
 * Note: payOS webhook remains active regardless of this flag so incoming payments are never dropped.
 */
export function isBillingEnabled(): boolean {
  return process.env.BILLING_ENABLED === "true";
}
