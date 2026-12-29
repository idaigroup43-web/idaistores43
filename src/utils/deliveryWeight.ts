/**
 * Weight parsing & weight-based delivery charge calculator for IDAI STORES 43.
 *
 * Approximate suggested rates (PKR):
 *   0.5 kg -> 300
 *   1.0 kg -> 350
 *   1.5 kg -> 400
 *   2.0 kg -> 450
 *   Each additional 0.5 kg step -> +50 PKR
 *
 * Products with no weight set (empty, 0, or unparseable) are skipped silently.
 */

export function parseWeightToKg(raw?: string | number | null): number {
  if (raw === null || raw === undefined) return 0;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    return Number(raw.toFixed(4));
  }

  const s = String(raw).trim().toLowerCase();
  if (!s) return 0;

  // Match first numeric token + optional unit right after (supports "500g", "1.5 kg", "0.25kgs", "250 gm", "1000 grams", "2 lbs")
  const match = s.match(/(\d+(?:\.\d+)?)\s*([a-z]*)/);
  if (!match) return 0;

  const num = Number(match[1]);
  if (!Number.isFinite(num) || num <= 0) return 0;

  const unit = match[2] || '';
  if (unit === 'g' || unit === 'gm' || unit === 'gms' || unit === 'gram' || unit === 'grams') {
    return Number((num / 1000).toFixed(4));
  }
  if (unit === 'mg' || unit === 'milligram' || unit === 'milligrams') {
    return Number((num / 1_000_000).toFixed(4));
  }
  if (unit === 'lb' || unit === 'lbs' || unit === 'pound' || unit === 'pounds') {
    return Number((num * 0.453592).toFixed(4));
  }
  if (unit === 'oz' || unit === 'ounce' || unit === 'ounces') {
    return Number((num * 0.0283495).toFixed(4));
  }
  if (unit === 'kg' || unit === 'kgs' || unit === 'kilo' || unit === 'kilogram' || unit === 'kilograms') {
    return Number(num.toFixed(4));
  }

  // Plain number without unit: treat as kg (standard product weight entry in CMS)
  return Number(num.toFixed(4));
}

export interface WeightDeliveryRates {
  rate500g?: number; // Up to 0.500 gm (default 300)
  rate1kg?: number; // Over 0.500 gm up to 1 kg (default 350)
  rateExtraPerKg?: number; // Each extra 1 kg above 1 kg (default 100)
}

export function resolveWeightDeliveryRates(rates?: WeightDeliveryRates): {
  rate500g: number;
  rate1kg: number;
  rateExtraPerKg: number;
} {
  const rate500g =
    rates?.rate500g !== undefined && Number.isFinite(Number(rates.rate500g))
      ? Math.max(0, Number(rates.rate500g))
      : 300;
  const rate1kg =
    rates?.rate1kg !== undefined && Number.isFinite(Number(rates.rate1kg))
      ? Math.max(0, Number(rates.rate1kg))
      : 350;
  const rateExtraPerKg =
    rates?.rateExtraPerKg !== undefined && Number.isFinite(Number(rates.rateExtraPerKg))
      ? Math.max(0, Number(rates.rateExtraPerKg))
      : 100;
  return { rate500g, rate1kg, rateExtraPerKg };
}

export function calculateWeightBasedDeliveryFee(
  totalWeightKg: number,
  rates?: WeightDeliveryRates
): number {
  const safe = Number(totalWeightKg);
  if (!Number.isFinite(safe) || safe <= 0) return 0;
  const { rate500g, rate1kg, rateExtraPerKg } = resolveWeightDeliveryRates(rates);
  // Up to 0.500 gm (guard floating-point noise like 0.5000000001)
  if (safe <= 0.5 + 1e-9) return Math.round(rate500g);
  // Above 0.500 gm up to 1.0 kg
  if (safe <= 1 + 1e-9) return Math.round(rate1kg);
  // Above 1.0 kg: charge rate1kg + rateExtraPerKg for each additional 1 kg step
  const extraKgSteps = Math.max(1, Math.ceil(safe - 1 - 1e-9));
  return Math.round(rate1kg + extraKgSteps * rateExtraPerKg);
}

export interface CartWeightSummary {
  totalWeightKg: number;
  itemsWithWeight: number;
  itemsWithoutWeight: number;
  suggestedFee: number;
}

export function calculateCartWeightSummary(
  entries: Array<{ weight?: string | number | null; qty: number }>,
  rates?: WeightDeliveryRates
): CartWeightSummary {
  let totalWeightKg = 0;
  let itemsWithWeight = 0;
  let itemsWithoutWeight = 0;

  for (const entry of entries) {
    const qty = Math.max(0, Number(entry.qty) || 0);
    if (qty <= 0) continue;
    const perUnitKg = parseWeightToKg(entry.weight);
    if (perUnitKg > 0) {
      totalWeightKg += perUnitKg * qty;
      itemsWithWeight += 1;
    } else {
      itemsWithoutWeight += 1;
    }
  }

  const roundedKg = Number(totalWeightKg.toFixed(3));
  return {
    totalWeightKg: roundedKg,
    itemsWithWeight,
    itemsWithoutWeight,
    suggestedFee: calculateWeightBasedDeliveryFee(roundedKg, rates),
  };
}

export function formatWeightKg(kg?: number | null): string {
  const safe = Number(kg);
  if (!Number.isFinite(safe) || safe <= 0) return '0 kg';
  const rounded = Number(safe.toFixed(2));
  return `${rounded} kg`;
}
