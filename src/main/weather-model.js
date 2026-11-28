'use strict';

// Weather response shaping (pure, unit-tested). The main process owns the
// network request; only bounded display fields reach the renderer.

const MAX_CITY_LENGTH = 80;

function cleanCity(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_CITY_LENGTH);
}

function geocodeUrl(city) {
  const name = cleanCity(city);
  if (!name) return null;
  return `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=en&format=json`;
}

function forecastUrl(latitude, longitude) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
    + '&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&timezone=auto';
}

function normalizeWeather(place, forecast) {
  const first = place?.results?.[0];
  if (!first || !forecast?.current) return null;
  const current = forecast.current;
  const temperature = Number(current.temperature_2m);
  const humidity = Number(current.relative_humidity_2m);
  const wind = Number(current.wind_speed_10m);
  return {
    city: String(first.name || '').slice(0, MAX_CITY_LENGTH),
    country: String(first.country || '').slice(0, MAX_CITY_LENGTH),
    temperature: Number.isFinite(temperature) ? Math.round(temperature * 10) / 10 : null,
    humidity: Number.isFinite(humidity) ? Math.round(humidity) : null,
    wind: Number.isFinite(wind) ? Math.round(wind) : null,
    code: Number.isFinite(Number(current.weather_code)) ? Number(current.weather_code) : null,
    time: typeof current.time === 'string' ? current.time.slice(0, 16) : '',
  };
}

module.exports = { MAX_CITY_LENGTH, cleanCity, geocodeUrl, forecastUrl, normalizeWeather };
