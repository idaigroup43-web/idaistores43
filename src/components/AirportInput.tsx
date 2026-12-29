import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Plane } from 'lucide-react';
import { findAirportByCode, INTERNATIONAL_AIRPORTS } from '../data/airports';

interface AirportInputProps {
  value: string;
  onChange: (code: string) => void;
  placeholder?: string;
  className?: string;
}

export const AirportInput: React.FC<AirportInputProps> = ({
  value,
  onChange,
  placeholder = 'Code / City (e.g. MCT)',
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(value || '');
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setQuery(value || '');
  }, [value]);

  useEffect(() => {
    const handleOutside = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const matched = useMemo(() => findAirportByCode(value), [value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return INTERNATIONAL_AIRPORTS.slice(0, 40);
    return INTERNATIONAL_AIRPORTS.filter(
      (a) =>
        a.code.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.city.toLowerCase().includes(q) ||
        a.country.toLowerCase().includes(q)
    ).slice(0, 40);
  }, [query]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <input
          type="text"
          value={open ? query : value || ''}
          onFocus={() => {
            setQuery(value || '');
            setOpen(true);
          }}
          onChange={(e) => {
            const next = e.target.value.toUpperCase();
            setQuery(next);
            setOpen(true);
            // If user types a direct 3-letter IATA code or clears the input, update immediately
            if (next === '' || /^[A-Z]{3}$/.test(next.trim())) {
              onChange(next.trim());
            } else {
              onChange(next);
            }
          }}
          placeholder={placeholder}
          title={matched ? `${matched.code} — ${matched.name} (${matched.city}, ${matched.country})` : undefined}
          className="w-full px-2.5 py-2 pr-7 rounded-lg border border-slate-200 bg-white font-mono-num uppercase text-xs focus:outline-none focus:border-emerald-500"
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setOpen((v) => !v)}
          className="absolute right-1.5 text-slate-400 hover:text-slate-700 p-0.5 cursor-pointer"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>

      {matched && !open && (
        <div className="mt-0.5 text-[10px] text-slate-500 truncate">
          {matched.city} · {matched.name}
        </div>
      )}

      {open && (
        <div className="absolute left-0 right-0 top-full mt-1 z-[80] min-w-[260px] max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl py-1">
          {filtered.length === 0 ? (
            <div className="px-3 py-2 text-[11px] text-slate-500">
              No matching airport — using custom code <strong>{query || '—'}</strong>
            </div>
          ) : (
            filtered.map((a) => (
              <button
                key={a.code}
                type="button"
                onMouseDown={(ev) => {
                  ev.preventDefault();
                  onChange(a.code);
                  setQuery(a.code);
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-1.5 hover:bg-emerald-50 flex items-center justify-between gap-2 text-xs cursor-pointer ${
                  value === a.code ? 'bg-emerald-50/80 font-semibold text-emerald-900' : 'text-slate-700'
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-slate-900">
                    <span className="font-mono-num font-bold text-emerald-700 mr-1.5">{a.code}</span>
                    {a.name}
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">
                    {a.city}, {a.country}
                  </div>
                </div>
                <Plane className="w-3 h-3 text-slate-300 shrink-0" />
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
};
