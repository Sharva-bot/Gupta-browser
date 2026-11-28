(async () => {
  const { t } = blancI18n;
  const api = window.bowserPages.weather;
  const form = document.getElementById('searchForm');
  const cityInput = document.getElementById('city');
  const errorEl = document.getElementById('error');
  const card = document.getElementById('card');
  const cityName = document.getElementById('cityName');
  const tempEl = document.getElementById('temp');
  const summaryEl = document.getElementById('summary');
  const humidityEl = document.getElementById('humidity');
  const windEl = document.getElementById('wind');
  const updatedEl = document.getElementById('updated');
  const STORAGE_KEY = 'gupta.weather.city';

  function summaryFor(code) {
    if (code === 0) return t('weather.clear');
    if (code === 1 || code === 2) return t('weather.cloudy');
    if (code === 3) return t('weather.overcast');
    if (code === 45 || code === 48) return t('weather.fog');
    if (code >= 51 && code <= 67) return t('weather.rain');
    if (code >= 71 && code <= 77) return t('weather.snow');
    if (code >= 80 && code <= 82) return t('weather.rain');
    if (code >= 85 && code <= 86) return t('weather.snow');
    if (code >= 95) return t('weather.storm');
    return t('weather.unknown');
  }

  const ERROR_KEYS = {
    empty: 'weather.error.empty',
    notFound: 'weather.error.notFound',
    network: 'weather.error.network',
  };

  function showError(error) {
    card.hidden = true;
    errorEl.hidden = false;
    errorEl.textContent = t(ERROR_KEYS[error] || ERROR_KEYS.network);
  }

  async function lookup(city) {
    const result = await api.lookup(city);
    if (result?.error) return showError(result.error);
    errorEl.hidden = true;
    card.hidden = false;
    const place = [result.city, result.country].filter(Boolean).join(', ');
    cityName.textContent = place || city;
    tempEl.textContent = result.temperature === null ? '--' : `${result.temperature}°C`;
    summaryEl.textContent = summaryFor(result.code);
    humidityEl.textContent = `${t('weather.humidity')} ${result.humidity ?? '--'}%`;
    windEl.textContent = `${t('weather.wind')} ${result.wind ?? '--'} km/h`;
    updatedEl.textContent = result.time || '';
    try { localStorage.setItem(STORAGE_KEY, city); } catch {}
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const city = cityInput.value.trim();
    if (!city) return showError('empty');
    void lookup(city);
  });

  let saved = '';
  try { saved = localStorage.getItem(STORAGE_KEY) || ''; } catch {}
  if (saved) {
    cityInput.value = saved;
    void lookup(saved);
  }
})();
