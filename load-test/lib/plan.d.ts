export const TIERS: Record<string, number>;
export const PERSONAS: Record<string, { weight: number; sessionSec: number; requests: number; browser: boolean; label: string }>;
export const DEFAULTS: { concurrency: number; rampUpSec: number; holdSec: number; browserShare: number; maxBrowserVus: number; headroom: number; weights: Record<string, number> | null };
export interface PersonaPlan {
  weight: number;
  concurrent: number;
  sessionsPerSec: number;
  rps: number;
  protocol: { ratePerSec: number; preAllocatedVus: number; maxVus: number };
  browser: { ratePerSec: number; vus: number };
}
export interface Plan {
  tier: string;
  users: number;
  concurrent: number;
  rampUpSec: number;
  holdSec: number;
  targetRps: number;
  protocolVus: number;
  browserVus: number;
  personas: Record<string, PersonaPlan>;
}
export function parseTier(tier: string): { key: string; users: number };
export function buildPlan(tier: string, opts?: Partial<Omit<typeof DEFAULTS, "weights">> & { weights?: Record<string, number> | null }): Plan;
export function toScenarios(plan: Plan): Record<string, Record<string, unknown>>;
