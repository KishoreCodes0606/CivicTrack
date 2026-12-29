import type { Place } from '@civictrack/shared';
import { AppError } from '../utils/AppError.js';

export type Geocoder = { search: (query: string) => Promise<Place[]>; reverse: (lat: number, lng: number) => Promise<Place | null> };
type Options = { contact: string; intervalMs?: number; fetchImpl?: typeof fetch };
type Found = { display_name?: string; lat?: string; lon?: string };

const BASE = 'https://nominatim.openstreetmap.org';
const MAX_WAITING = 10;
const MAX_CACHED = 500;

const toPlace = ({ display_name, lat, lon }: Found): Place | null =>
  display_name && lat && lon ? { label: display_name, lat: Number(lat), lng: Number(lon) } : null;

const unavailable = () => new AppError(502, 'GEOCODER_FAILED', 'Address search is not responding. Place the pin by hand.');

/** OpenStreetMap Nominatim, following its usage policy: identified, one call a second, cached, no suggestions. */
export const createGeocoder = ({ contact, intervalMs = 1000, fetchImpl = fetch }: Options): Geocoder => {
  const cache = new Map<string, unknown>();
  let queue: Promise<unknown> = Promise.resolve();
  let waiting = 0;
  let lastCall = 0;

  const call = async (url: URL) => {
    const cached = cache.get(url.href);
    if (cached !== undefined) return cached;
    if (waiting >= MAX_WAITING) throw new AppError(429, 'RATE_LIMITED', 'Address search is busy. Try again shortly.');
    waiting += 1;
    const turn = queue.then(async () => {
      const wait = lastCall + intervalMs - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      lastCall = Date.now();
      const res = await fetchImpl(url.href, { headers: { 'User-Agent': `CivicTrack (${contact})` }, signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw unavailable();
      return res.json() as Promise<unknown>;
    });
    queue = turn.catch(() => {});
    try {
      const value = await turn.catch((error) => { throw error instanceof AppError ? error : unavailable(); });
      if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!);
      cache.set(url.href, value);
      return value;
    } finally {
      waiting -= 1;
    }
  };

  const address = (path: string, params: Record<string, string>) => {
    const url = new URL(path, BASE);
    url.search = new URLSearchParams({ format: 'jsonv2', ...params }).toString();
    return url;
  };

  return {
    search: async (q) => ((await call(address('/search', { q, limit: '5' }))) as Found[]).flatMap((f) => toPlace(f) ?? []),
    reverse: async (lat, lng) => toPlace((await call(address('/reverse', { lat: lat.toFixed(5), lon: lng.toFixed(5) }))) as Found),
  };
};
