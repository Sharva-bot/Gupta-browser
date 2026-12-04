const test = require('node:test');
const assert = require('node:assert/strict');
const {
  cleanCity,
  geocodeUrl,
  forecastUrl,
  normalizeWeather,
} = require('../../src/main/weather-model');

test('city input is bounded and encoded in the geocoding URL', () => {
  assert.equal(cleanCity('  New   York  '), 'New York');
  assert.equal(cleanCity(''), '');
  assert.equal(geocodeUrl(''), null);
  const url = geocodeUrl('São Paulo');
  assert.match(url, /^https:\/\/geocoding-api\.open-meteo\.com\/v1\/search/);
  assert.match(url, /name=S%C3%A3o%20Paulo/);
  assert.match(url, /count=1/);
});

test('forecast URL is built only from numeric coordinates', () => {
  assert.equal(forecastUrl('x', 2), null);
  const url = forecastUrl(40.7128, -74.006);
  assert.match(url, /latitude=40\.7128/);
  assert.match(url, /longitude=-74\.006/);
  assert.match(url, /current=temperature_2m/);
  assert.match(url, /hourly=temperature_2m/);
  assert.match(url, /forecast_days=1/);
});

test('weather response is bounded to display fields', () => {
  const result = normalizeWeather(
    { results: [{ name: 'Berlin', country: 'Germany', latitude: 52.5, longitude: 13.4 }] },
    {
      current: { temperature_2m: 18.26, relative_humidity_2m: 61, weather_code: 2,
        wind_speed_10m: 11.4, time: '2026-11-27T12:15', apparent_temperature: 17.4,
        is_day: 1, precipitation: 0.2, surface_pressure: 1013.2, wind_direction_10m: 240 },
      hourly: {
        time: ['2026-11-27T12:00', '2026-11-27T13:00', '2026-11-27T14:00'],
        temperature_2m: [18, 19, 20],
        weather_code: [2, 1, 0],
        precipitation_probability: [10, 20, 5],
      },
    }
  );
  assert.equal(result.city, 'Berlin');
  assert.equal(result.country, 'Germany');
  assert.equal(result.temperature, 18.3);
  assert.equal(result.humidity, 61);
  assert.equal(result.wind, 11);
  assert.equal(result.code, 2);
  assert.equal(result.time, '2026-11-27T12:15');
  assert.equal(result.feelsLike, 17.4);
  assert.equal(result.isDay, true);
  assert.equal(result.pressure, 1013);
  assert.equal(result.hourly.length, 3);
  assert.equal(result.hourly[0].time, '12:00');
  assert.equal(normalizeWeather({}, {}), null);
});
