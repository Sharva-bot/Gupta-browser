// Weather lookup (main process): the renderer never makes a network request.
// Open-Meteo needs no key; only a city typed by the user is sent.

const { cleanCity, geocodeUrl, forecastUrl, normalizeWeather } = require('./weather-model');

const TIMEOUT_MS = 8000;
const CACHE_LIMIT = 20;
const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map();

async function getJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`weather HTTP ${response.status}`);
  return response.json();
}

async function lookup(input) {
  const city = cleanCity(typeof input === 'string' ? input : input?.city);
  if (!city) return { error: 'empty' };
  const cached = cache.get(city.toLowerCase());
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.value;
  try {
    const geoUrl = geocodeUrl(city);
    if (!geoUrl) return { error: 'empty' };
    const place = await getJson(geoUrl);
    const first = place?.results?.[0];
    if (!first) return { error: 'notFound' };
    const url = forecastUrl(first.latitude, first.longitude);
    if (!url) return { error: 'notFound' };
    const forecast = await getJson(url);
    const value = normalizeWeather(place, forecast);
    if (!value) return { error: 'notFound' };
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
    cache.set(city.toLowerCase(), { at: Date.now(), value });
    return value;
  } catch {
    return { error: 'network' };
  }
}

module.exports = { lookup };
