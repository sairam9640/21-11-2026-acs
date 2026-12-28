import { Tenant } from '../models/Tenant.js';

export interface OpticalLevels {
  warningDbm: number;
  criticalDbm: number;
}

export const DEFAULT_LEVELS: OpticalLevels = { warningDbm: -24.5, criticalDbm: -27 };
const cache = new Map<string, { levels: OpticalLevels; until: number }>();

/** The signal limits an ISP chose, or the usual ones. */
export const opticalLevels = async (tenantId: unknown): Promise<OpticalLevels> => {
  const key = String(tenantId || '');
  if (!key) return DEFAULT_LEVELS;
  const known = cache.get(key);
  if (known && known.until > Date.now()) return known.levels;
  const saved: any = (await Tenant.findById(key).select('opticalThresholds').lean())?.opticalThresholds;
  // Records carry -27 / -30 from an old default that nothing used; only a choice of the operator counts.
  const levels = saved?.chosen ? { warningDbm: saved.warningDbm, criticalDbm: saved.criticalDbm } : DEFAULT_LEVELS;
  cache.set(key, { levels, until: Date.now() + 60_000 });
  return levels;
};

export const forgetOpticalLevels = (tenantId: unknown) => cache.delete(String(tenantId));

export const opticalStatusOf = (rxDbm: number, levels: OpticalLevels): 'critical' | 'warning' | 'normal' =>
  rxDbm < levels.criticalDbm ? 'critical' : rxDbm < levels.warningDbm ? 'warning' : 'normal';
