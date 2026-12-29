import React, { useMemo } from 'react';

export interface CountryDialCodeOption {
  code: string;
  dial: string;
  label: string;
  flag: string;
}

export const COUNTRY_DIAL_CODES: CountryDialCodeOption[] = [
  { code: 'PK', dial: '+92', label: 'Pakistan', flag: 'PK' },
  { code: 'AE', dial: '+971', label: 'UAE', flag: 'AE' },
  { code: 'SA', dial: '+966', label: 'Saudi Arabia', flag: 'SA' },
  { code: 'IN', dial: '+91', label: 'India', flag: 'IN' },
  { code: 'GB', dial: '+44', label: 'United Kingdom', flag: 'GB' },
  { code: 'US', dial: '+1', label: 'USA / Canada', flag: 'US' },
  { code: 'QA', dial: '+974', label: 'Qatar', flag: 'QA' },
  { code: 'OM', dial: '+968', label: 'Oman', flag: 'OM' },
  { code: 'KW', dial: '+965', label: 'Kuwait', flag: 'KW' },
  { code: 'BH', dial: '+973', label: 'Bahrain', flag: 'BH' },
  { code: 'MY', dial: '+60', label: 'Malaysia', flag: 'MY' },
  { code: 'TR', dial: '+90', label: 'Turkey', flag: 'TR' },
  { code: 'CN', dial: '+86', label: 'China', flag: 'CN' },
  { code: 'DE', dial: '+49', label: 'Germany', flag: 'DE' },
  { code: 'AU', dial: '+61', label: 'Australia', flag: 'AU' },
  { code: 'AF', dial: '+93', label: 'Afghanistan', flag: 'AF' },
  { code: 'BD', dial: '+880', label: 'Bangladesh', flag: 'BD' },
];

const SORTED_BY_DIAL_LEN = [...COUNTRY_DIAL_CODES].sort(
  (a, b) => b.dial.length - a.dial.length
);

export function parsePhoneWithCountryCode(raw: string): {
  dial: string;
  localNumber: string;
} {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { dial: '+92', localNumber: '' };
  }

  let normalized = trimmed.replace(/[^\d+]/g, '');
  if (normalized.startsWith('00')) {
    normalized = `+${normalized.slice(2)}`;
  }

  if (normalized.startsWith('+')) {
    const matched = SORTED_BY_DIAL_LEN.find((c) => normalized.startsWith(c.dial));
    if (matched) {
      let rest = normalized.slice(matched.dial.length).replace(/\D/g, '');
      // Avoid redundant leading 0 when country code is already set (e.g. +92 0300 -> 300)
      if (rest.startsWith('0')) {
        rest = rest.replace(/^0+/, '');
      }
      return { dial: matched.dial, localNumber: rest };
    }
    return { dial: '+92', localNumber: normalized.replace(/^\+/, '').replace(/\D/g, '') };
  }

  const digits = normalized.replace(/\D/g, '');
  // Match raw digits starting with country code without '+' (e.g. 923001234567)
  if (digits.length >= 11) {
    const matchedNoPlus = SORTED_BY_DIAL_LEN.find((c) => {
      const codeDigits = c.dial.slice(1);
      return digits.startsWith(codeDigits) && digits.length >= codeDigits.length + 7;
    });
    if (matchedNoPlus) {
      let rest = digits.slice(matchedNoPlus.dial.length - 1);
      if (rest.startsWith('0')) rest = rest.replace(/^0+/, '');
      return { dial: matchedNoPlus.dial, localNumber: rest };
    }
  }

  // Legacy local numbers (e.g. 0300-1234567) default to Pakistan (+92)
  const local = digits.startsWith('0') ? digits.slice(1) : digits;
  return { dial: '+92', localNumber: local };
}

export function formatPhoneWithCountryCode(dial: string, localRaw: string): string {
  const safeDial = COUNTRY_DIAL_CODES.some((c) => c.dial === dial) ? dial : '+92';
  let digits = (localRaw || '').replace(/\D/g, '');
  const codeDigits = safeDial.slice(1);
  if (digits.startsWith(`00${codeDigits}`) && digits.length > codeDigits.length + 8) {
    digits = digits.slice(codeDigits.length + 2);
  } else if (digits.startsWith(codeDigits) && digits.length > codeDigits.length + 9) {
    digits = digits.slice(codeDigits.length);
  }
  digits = digits.replace(/^0+/, '');
  if (!digits) return '';
  return `${safeDial} ${digits.slice(0, 15)}`;
}

interface PhoneInputWithCountryCodeProps {
  value: string;
  onChange: (combined: string) => void;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  className?: string;
  selectClassName?: string;
  inputClassName?: string;
  id?: string;
  name?: string;
}

export const PhoneInputWithCountryCode: React.FC<PhoneInputWithCountryCodeProps> = ({
  value,
  onChange,
  disabled = false,
  required = false,
  placeholder = '3001234567',
  className = '',
  selectClassName = '',
  inputClassName = '',
  id,
  name,
}) => {
  const parsed = useMemo(() => parsePhoneWithCountryCode(value), [value]);

  const handleDialChange = (nextDial: string) => {
    if (!parsed.localNumber) {
      onChange('');
      return;
    }
    onChange(formatPhoneWithCountryCode(nextDial, parsed.localNumber));
  };

  const handleLocalChange = (rawInput: string) => {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      onChange('');
      return;
    }
    if (trimmed.startsWith('+') || trimmed.startsWith('00')) {
      const reparsed = parsePhoneWithCountryCode(trimmed);
      onChange(formatPhoneWithCountryCode(reparsed.dial, reparsed.localNumber));
      return;
    }
    onChange(formatPhoneWithCountryCode(parsed.dial, trimmed));
  };

  return (
    <div className={`flex items-stretch gap-1.5 ${className}`}>
      <select
        aria-label="Country code"
        disabled={disabled}
        value={parsed.dial}
        onChange={(e) => handleDialChange(e.target.value)}
        className={`w-[106px] shrink-0 px-2 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-semibold text-xs font-mono-num focus:outline-none focus:border-emerald-600 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed ${selectClassName}`}
      >
        {COUNTRY_DIAL_CODES.map((c) => (
          <option key={c.code} value={c.dial}>
            {c.code} {c.dial}
          </option>
        ))}
      </select>
      <input
        id={id}
        name={name}
        type="tel"
        inputMode="numeric"
        required={required}
        disabled={disabled}
        maxLength={20}
        value={parsed.localNumber}
        onChange={(e) => handleLocalChange(e.target.value)}
        placeholder={placeholder}
        className={`flex-1 min-w-0 px-3 py-2 border border-slate-300 rounded-lg font-mono-num text-xs focus:outline-none focus:border-emerald-600 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed ${inputClassName}`}
      />
    </div>
  );
};
