import React, { useMemo, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
} from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin, Navigation } from 'lucide-react';
import { SalespersonCheckIn } from '../types';
import { formatCurrency } from '../data/store';

export interface SalespersonMapStats {
  name: string;
  count: number;
  totalSales: number;
  paid: number;
  due: number;
}

interface SalespersonMapProps {
  locations: SalespersonCheckIn[];
  statsByName: Record<string, SalespersonMapStats>;
  currency: string;
  selectedName?: string;
  onSelectName?: (name: string) => void;
}

const DEFAULT_CENTER = { lat: 30.3753, lng: 69.3451 };

export const SalespersonMap: React.FC<SalespersonMapProps> = ({
  locations,
  statsByName,
  currency,
  selectedName,
  onSelectName,
}) => {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  const [activePinId, setActivePinId] = useState<string | null>(null);

  // Latest check-in per salesperson so map stays readable
  const latestBySalesperson = useMemo(() => {
    const map = new Map<string, SalespersonCheckIn>();
    const sorted = [...locations].sort(
      (a, b) =>
        (Number(b.updatedAt) || Date.parse(b.createdAt) || 0) -
        (Number(a.updatedAt) || Date.parse(a.createdAt) || 0)
    );
    for (const loc of sorted) {
      if (!Number.isFinite(loc.lat) || !Number.isFinite(loc.lng)) continue;
      const key = (loc.salespersonName || '').trim().toUpperCase();
      if (!key) continue;
      if (!map.has(key)) {
        map.set(key, loc);
      }
    }
    return Array.from(map.values());
  }, [locations]);

  const focusedLoc = useMemo(() => {
    if (activePinId) {
      return latestBySalesperson.find((l) => l.id === activePinId) || null;
    }
    if (selectedName) {
      return (
        latestBySalesperson.find(
          (l) => l.salespersonName.trim().toUpperCase() === selectedName.trim().toUpperCase()
        ) || null
      );
    }
    return null;
  }, [activePinId, selectedName, latestBySalesperson]);

  const mapCenter = useMemo(() => {
    if (focusedLoc) return { lat: focusedLoc.lat, lng: focusedLoc.lng };
    if (latestBySalesperson.length > 0) {
      const avgLat =
        latestBySalesperson.reduce((s, l) => s + l.lat, 0) / latestBySalesperson.length;
      const avgLng =
        latestBySalesperson.reduce((s, l) => s + l.lng, 0) / latestBySalesperson.length;
      return { lat: avgLat, lng: avgLng };
    }
    return DEFAULT_CENTER;
  }, [focusedLoc, latestBySalesperson]);

  const defaultZoom = latestBySalesperson.length === 0 ? 5 : latestBySalesperson.length === 1 ? 13 : 8;

  if (!apiKey) {
    return (
      <div className="h-[380px] rounded-xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center p-6 text-center text-xs text-slate-600 gap-2">
        <MapPin className="w-7 h-7 text-slate-400" />
        <div className="font-semibold text-slate-800">Google Maps API key not loaded yet</div>
        <p className="max-w-sm text-slate-500">
          Restart the app preview once after Google Maps setup completes to activate the live
          interactive map.
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-[380px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
      <APIProvider apiKey={apiKey} language="en" region="PK">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={mapCenter}
          center={focusedLoc ? { lat: focusedLoc.lat, lng: focusedLoc.lng } : undefined}
          defaultZoom={defaultZoom}
          gestureHandling="cooperative"
          className="w-full h-full"
        >
          {latestBySalesperson.map((loc) => {
            const isSelected =
              focusedLoc?.id === loc.id ||
              (selectedName &&
                loc.salespersonName.trim().toUpperCase() === selectedName.trim().toUpperCase());
            return (
              <AdvancedMarker
                key={loc.id}
                position={{ lat: loc.lat, lng: loc.lng }}
                title={`${loc.salespersonName} — Last Check-In`}
                onClick={() => {
                  setActivePinId(loc.id);
                  onSelectName?.(loc.salespersonName);
                }}
              >
                <Pin
                  background={isSelected ? '#4f46e5' : '#059669'}
                  borderColor={isSelected ? '#312e81' : '#065f46'}
                  glyphColor="#ffffff"
                />
              </AdvancedMarker>
            );
          })}

          {focusedLoc && (
            <InfoWindow
              position={{ lat: focusedLoc.lat, lng: focusedLoc.lng }}
              onCloseClick={() => setActivePinId(null)}
            >
              <div className="text-xs text-slate-800 min-w-[200px] space-y-1.5 p-0.5">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Navigation className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="uppercase">{focusedLoc.salespersonName}</span>
                </div>
                {(() => {
                  const st =
                    statsByName[focusedLoc.salespersonName.trim().toUpperCase()] || null;
                  if (!st) return null;
                  return (
                    <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-200 font-mono-num text-[11px]">
                      <div>
                        <span className="text-slate-500 block">Sales ({st.count})</span>
                        <span className="font-bold text-slate-900">
                          {formatCurrency(currency, st.totalSales)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Collected</span>
                        <span className="font-bold text-emerald-700">
                          {formatCurrency(currency, st.paid)}
                        </span>
                      </div>
                    </div>
                  );
                })()}
                <div className="text-[11px] text-slate-600 pt-1 border-t border-slate-200 space-y-0.5">
                  <div className="font-mono-num">
                    {focusedLoc.lat.toFixed(5)}, {focusedLoc.lng.toFixed(5)}
                    {focusedLoc.accuracy ? ` (±${focusedLoc.accuracy}m)` : ''}
                  </div>
                  {focusedLoc.note && <div className="text-slate-700">{focusedLoc.note}</div>}
                  <div className="text-[10px] text-slate-400">
                    {new Date(focusedLoc.createdAt).toLocaleString()}
                  </div>
                </div>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${focusedLoc.lat},${focusedLoc.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:underline pt-0.5"
                >
                  <span>Open in Google Maps</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </APIProvider>

      {latestBySalesperson.length === 0 && (
        <div className="pointer-events-none absolute bottom-3 left-3 right-3 sm:right-auto sm:max-w-sm bg-white/95 backdrop-blur border border-slate-200 rounded-xl px-3.5 py-2.5 shadow-md text-xs text-slate-700">
          <div className="font-bold text-slate-900">No GPS check-ins recorded yet</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Click &ldquo;Check In My GPS Location&rdquo; above to pin a salesperson&apos;s live
            location on Google Maps.
          </div>
        </div>
      )}
    </div>
  );
};
