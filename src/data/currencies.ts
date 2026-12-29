export interface GlobalCurrencyInfo {
  code: string;
  name: string;
  decimals: number;
  /** Default international units per 1 USD */
  defaultRatePerUsd: number;
}

export const GLOBAL_CURRENCIES: GlobalCurrencyInfo[] = [
  { code: 'USD', name: 'US Dollar', decimals: 2, defaultRatePerUsd: 1 },
  { code: 'PKR', name: 'Pakistani Rupee', decimals: 2, defaultRatePerUsd: 278.5 },
  { code: 'OMR', name: 'Omani Rial', decimals: 3, defaultRatePerUsd: 0.385 },
  { code: 'SAR', name: 'Saudi Riyal', decimals: 2, defaultRatePerUsd: 3.75 },
  { code: 'AED', name: 'UAE Dirham', decimals: 2, defaultRatePerUsd: 3.6725 },
  { code: 'QAR', name: 'Qatari Riyal', decimals: 2, defaultRatePerUsd: 3.64 },
  { code: 'KWD', name: 'Kuwaiti Dinar', decimals: 3, defaultRatePerUsd: 0.307 },
  { code: 'BHD', name: 'Bahraini Dinar', decimals: 3, defaultRatePerUsd: 0.376 },
  { code: 'JOD', name: 'Jordanian Dinar', decimals: 3, defaultRatePerUsd: 0.709 },
  { code: 'GBP', name: 'British Pound', decimals: 2, defaultRatePerUsd: 0.79 },
  { code: 'EUR', name: 'Euro', decimals: 2, defaultRatePerUsd: 0.92 },
  { code: 'CAD', name: 'Canadian Dollar', decimals: 2, defaultRatePerUsd: 1.39 },
  { code: 'AUD', name: 'Australian Dollar', decimals: 2, defaultRatePerUsd: 1.53 },
  { code: 'CHF', name: 'Swiss Franc', decimals: 2, defaultRatePerUsd: 0.88 },
  { code: 'INR', name: 'Indian Rupee', decimals: 2, defaultRatePerUsd: 84.0 },
  { code: 'BDT', name: 'Bangladeshi Taka', decimals: 2, defaultRatePerUsd: 119.5 },
  { code: 'LKR', name: 'Sri Lankan Rupee', decimals: 2, defaultRatePerUsd: 295.0 },
  { code: 'NPR', name: 'Nepalese Rupee', decimals: 2, defaultRatePerUsd: 134.5 },
  { code: 'TRY', name: 'Turkish Lira', decimals: 2, defaultRatePerUsd: 34.5 },
  { code: 'EGP', name: 'Egyptian Pound', decimals: 2, defaultRatePerUsd: 49.5 },
  { code: 'MYR', name: 'Malaysian Ringgit', decimals: 2, defaultRatePerUsd: 4.45 },
  { code: 'SGD', name: 'Singapore Dollar', decimals: 2, defaultRatePerUsd: 1.34 },
  { code: 'IDR', name: 'Indonesian Rupiah', decimals: 0, defaultRatePerUsd: 15850 },
  { code: 'THB', name: 'Thai Baht', decimals: 2, defaultRatePerUsd: 34.5 },
  { code: 'PHP', name: 'Philippine Peso', decimals: 2, defaultRatePerUsd: 58.5 },
  { code: 'CNY', name: 'Chinese Yuan', decimals: 2, defaultRatePerUsd: 7.24 },
  { code: 'JPY', name: 'Japanese Yen', decimals: 0, defaultRatePerUsd: 154.0 },
  { code: 'ZAR', name: 'South African Rand', decimals: 2, defaultRatePerUsd: 18.1 },
  { code: 'NGN', name: 'Nigerian Naira', decimals: 2, defaultRatePerUsd: 1650 },
  { code: 'KES', name: 'Kenyan Shilling', decimals: 2, defaultRatePerUsd: 129.0 },
];

export const ALL_CURRENCY_CODES: string[] = GLOBAL_CURRENCIES.map((c) => c.code);

export const DEFAULT_RATES_PER_USD: Record<string, number> = GLOBAL_CURRENCIES.reduce(
  (acc, c) => {
    acc[c.code] = c.defaultRatePerUsd;
    return acc;
  },
  {} as Record<string, number>
);

export const COUNTRY_TO_CURRENCY: Record<string, string> = {
  Pakistan: 'PKR',
  Oman: 'OMR',
  'United Arab Emirates': 'AED',
  'Saudi Arabia': 'SAR',
  Qatar: 'QAR',
  Kuwait: 'KWD',
  Bahrain: 'BHD',
  Jordan: 'JOD',
  India: 'INR',
  Bangladesh: 'BDT',
  'Sri Lanka': 'LKR',
  Nepal: 'NPR',
  'United Kingdom': 'GBP',
  'United States': 'USD',
  Canada: 'CAD',
  Australia: 'AUD',
  Germany: 'EUR',
  France: 'EUR',
  Italy: 'EUR',
  Spain: 'EUR',
  Netherlands: 'EUR',
  Switzerland: 'CHF',
  Turkey: 'TRY',
  Egypt: 'EGP',
  Malaysia: 'MYR',
  Singapore: 'SGD',
  Indonesia: 'IDR',
  Thailand: 'THB',
  Philippines: 'PHP',
  China: 'CNY',
  Japan: 'JPY',
  'South Africa': 'ZAR',
  Nigeria: 'NGN',
  Kenya: 'KES',
};

export const GLOBAL_COUNTRY_OPTIONS: string[] = [
  ...Object.keys(COUNTRY_TO_CURRENCY),
  'Other',
];

export function getCurrencyForCountry(country: string): string {
  return COUNTRY_TO_CURRENCY[country] || 'USD';
}

export function getCurrencyDecimals(currency: string | undefined): number {
  const code = (currency || 'USD').toUpperCase();
  const found = GLOBAL_CURRENCIES.find((c) => c.code === code);
  return found ? found.decimals : 2;
}

export function convertBetweenCurrencies(
  amount: number,
  fromCur: string | undefined,
  toCur: string | undefined,
  customRates?: Record<string, number>
): number {
  const amt = Number(amount) || 0;
  if (amt === 0) return 0;
  const f = (fromCur || 'USD').toUpperCase();
  const t = (toCur || 'USD').toUpperCase();
  if (f === t) return amt;
  const merged = { ...DEFAULT_RATES_PER_USD, ...(customRates || {}) };
  const fRate = merged[f] || 1;
  const tRate = merged[t] || 1;
  return (amt / fRate) * tRate;
}
