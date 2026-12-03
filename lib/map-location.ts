import { nearGcjBoundary, validCoordinate, wgs84ToGcj02, withinGcjRegion } from './amap.ts';

export type MapProviderId = 'amap' | 'google';
export type MapMode = 'auto' | MapProviderId;
export type CoordinateSystem = 'WGS84' | 'GCJ02';
export type PurchaseLocation = {
  name: string; city: string; lng: number; lat: number; coordinateSystem: CoordinateSystem;
  source: 'GPS' | 'Amap Geocoding' | 'Google Geocoding' | 'Manual' | 'Preset';
  country?: string; // Trusted metadata only, never parsed from a free-text address.
  accuracyMeters?: number; // Optional browser estimate, session only.
};
export const mapPreferenceKey = 'shike.map.mode.v1';
export function mapMode(value: unknown): MapMode { return value === 'amap' || value === 'google' ? value : 'auto'; }

function countryProvider(country?: string): MapProviderId | null {
  if (!country || !/^[A-Z]{2}$/.test(country) || country === 'ZZ') return null;
  if (!new Intl.DisplayNames(['en'], {type:'region', fallback:'none'}).of(country)) return null;
  return country === 'CN' ? 'amap' : 'google';
}

/** Simplified polygon cannot resolve border crossings. Use only well-inside city cores
 * around the Pearl River estuary; do not assign the entire SAR bounding boxes. */
function coordinateProvider(lng: number, lat: number): MapProviderId | null {
  if (!validCoordinate(lng,lat)) return null;
  if (lng>114.03 && lng<114.08 && lat>22.535 && lat<22.57) return 'amap'; // central Futian, away from the SAR boundary
  if (lng>114.12 && lng<114.24 && lat>22.27 && lat<22.37) return 'google'; // Hong Kong urban core
  if (lng>113.54 && lng<113.56 && lat>22.18 && lat<22.20) return 'google'; // Macau peninsula
  if (lng>113.5 && lng<114.45 && lat>22.1 && lat<22.58) return null;
  if (nearGcjBoundary(lng,lat)) return null;
  return withinGcjRegion(lng,lat) ? 'amap' : 'google';
}

export function resolveMap(mode: MapMode, selectedCountry: string, point: PurchaseLocation | null): MapProviderId | null {
  if (mode !== 'auto') return mode;
  return countryProvider(selectedCountry) ?? countryProvider(point?.country) ??
    (point?.coordinateSystem === 'WGS84' && (point.accuracyMeters===undefined || point.accuracyMeters<=1000)
      ? coordinateProvider(point.lng,point.lat) : null);
}

/** A projection for a single provider request. Never replace the original location with this. */
export function providerPoint(provider: MapProviderId | null, point: PurchaseLocation | null) {
  if (!provider || !point || !validCoordinate(point.lng,point.lat)) return null;
  if (provider === 'google') return point.coordinateSystem === 'WGS84' ? point : null;
  if (point.coordinateSystem === 'GCJ02') return point;
  const [lng,lat] = coordinateProvider(point.lng,point.lat) === 'google' ? [point.lng,point.lat] : wgs84ToGcj02(point.lng,point.lat);
  return {...point, lng, lat, coordinateSystem: 'GCJ02' as const};
}
