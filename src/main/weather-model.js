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
    + '&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,apparent_temperature,is_day,precipitation,surface_pressure,wind_direction_10m'
    + '&hourly=temperature_2m,weather_code,precipitation_probability&forecast_days=1&timezone=auto';
}

function boundedNumber(value, min, max, decimals = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const clamped = Math.max(min, Math.min(max, number));
  return Math.round(clamped * 10 ** decimals) / 10 ** decimals;
}

function nextHours(forecast, currentTime) {
  const hourly = forecast?.hourly;
  if (!Array.isArray(hourly?.time)) return [];
  const nowHour = typeof currentTime === 'string' ? currentTime.slice(0, 13) : '';
  const start = hourly.time.findIndex((time) => typeof time === 'string' && time.slice(0, 13) >= nowHour);
  const from = start < 0 ? 0 : start;
  return hourly.time.slice(from, from + 6).map((time, index) => ({
    time: String(time).slice(11, 16),
    temperature: boundedNumber(hourly.temperature_2m?.[from + index], -100, 100, 1),
    code: boundedNumber(hourly.weather_code?.[from + index], 0, 99),
    precipitation: boundedNumber(hourly.precipitation_probability?.[from + index], 0, 100),
  })).filter((hour) => /^\d\d:\d\d$/.test(hour.time));
}

function normalizeWeather(place, forecast) {
  const first = place?.results?.[0];
  if (!first || !forecast?.current) return null;
  const current = forecast.current;
  const time = typeof current.time === 'string' ? current.time.slice(0, 16) : '';
  return {
    city: String(first.name || '').slice(0, MAX_CITY_LENGTH),
    country: String(first.country || '').slice(0, MAX_CITY_LENGTH),
    temperature: boundedNumber(current.temperature_2m, -100, 100, 1),
    humidity: boundedNumber(current.relative_humidity_2m, 0, 100),
    wind: boundedNumber(current.wind_speed_10m, 0, 500),
    code: boundedNumber(current.weather_code, 0, 99),
    feelsLike: boundedNumber(current.apparent_temperature, -100, 100, 1),
    isDay: current.is_day !== 0,
    precipitation: boundedNumber(current.precipitation, 0, 1000, 1),
    pressure: boundedNumber(current.surface_pressure, 800, 1100),
    windDirection: boundedNumber(current.wind_direction_10m, 0, 360),
    time,
    hourly: nextHours(forecast, time),
  };
}

module.exports = { MAX_CITY_LENGTH, cleanCity, geocodeUrl, forecastUrl, normalizeWeather };
