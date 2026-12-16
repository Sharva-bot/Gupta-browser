(async () => {
  const { t } = blancI18n;
  const api = window.bowserPages.weather;
  const form = document.getElementById('searchForm');
  const cityInput = document.getElementById('city');
  const errorEl = document.getElementById('error');
  const card = document.getElementById('card');
  const byId = (id) => document.getElementById(id);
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

  function conditionFor(code) {
    if (code === 0) return 'clear';
    if (code === 1 || code === 2) return 'cloudy';
    if (code === 3) return 'overcast';
    if (code === 45 || code === 48) return 'fog';
    if (code >= 51 && code <= 67 || code >= 80 && code <= 82) return 'rain';
    if (code >= 71 && code <= 77 || code >= 85 && code <= 86) return 'snow';
    if (code >= 95) return 'storm';
    return 'cloudy';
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

  function setProgress(id, value) {
    const bar = byId(id);
    if (bar) bar.style.setProperty('--wx-progress', String(Math.max(0, Math.min(100, Number(value) || 0)) / 100));
  }

  function setText(id, value) {
    const element = byId(id);
    if (element) element.textContent = value;
  }

  function renderHourly(hours) {
    const list = byId('hourly');
    if (!list) return;
    list.replaceChildren();
    if (!Array.isArray(hours) || !hours.length) return;
    hours.forEach((hour, index) => {
      const item = document.createElement('div');
      item.className = 'wx-hour';
      item.style.setProperty('--i', String(index));
      const time = document.createElement('span');
      time.textContent = hour.time || '--:--';
      const temperature = document.createElement('strong');
      temperature.textContent = hour.temperature === null ? '--°' : `${hour.temperature}°`;
      const chance = document.createElement('small');
      chance.textContent = hour.precipitation ? `${hour.precipitation}%` : '—';
      item.append(time, temperature, chance);
      list.append(item);
    });
  }

  async function lookup(city) {
    const result = await api.lookup(city);
    if (result?.error) return showError(result.error);
    errorEl.hidden = true;
    card.hidden = false;

    const condition = conditionFor(result.code);
    window.blancWeatherCondition = condition;
    card.dataset.condition = condition;
    card.dataset.day = result.isDay ? 'day' : 'night';
    const storm = condition === 'storm';
    const rain = condition === 'rain';
    window.blancLightning?.setOptions({
      opacity: storm || rain ? 1 : 0,
      paused: !storm && !rain,
      bolts: storm ? 3 : 1,
      intensity: storm ? 1.2 : 0.65,
      flicker: storm ? 0.85 : 0.5,
      branches: storm ? 0.8 : 0.35,
    });

    const place = [result.city, result.country].filter(Boolean).join(', ');
    setText('cityName', place || city);
    setText('wxLiveBadge', summaryFor(result.code));
    setText('temp', result.temperature === null ? '--' : `${result.temperature}°C`);
    setText('summary', summaryFor(result.code));
    setText('wxFeels', result.feelsLike === null ? '' : `Feels like ${result.feelsLike}°C`);
    setText('updated', result.time || '');
    setText('humidity', `${t('weather.humidity')} ${result.humidity ?? '--'}%`);
    setText('wind', `${t('weather.wind')} ${result.wind ?? '--'} km/h`);
    setText('pressure', result.pressure === null ? '--' : `${result.pressure} hPa`);
    setText('precipitation', result.precipitation === null ? '--' : `${result.precipitation} mm`);
    setText('wxHumidityLabel', 'Humidity');
    setText('wxWindLabel', 'Wind');
    setText('wxPressureLabel', 'Pressure');
    setText('wxRainLabel', 'Precipitation');
    setText('wxHourTitle', 'Next hours');
    setProgress('humidityBar', result.humidity);
    setProgress('windBar', (result.wind ?? 0) * 4);
    setProgress('pressureBar', result.pressure === null ? 0 : ((result.pressure - 800) / 300) * 100);
    setProgress('precipitationBar', (result.precipitation ?? 0) * 10);
    renderHourly(result.hourly);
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

  const CLOCK_ZONES = {
    'America/New_York': 'New York',
    'America/Los_Angeles': 'Los Angeles',
    'America/Sao_Paulo': 'São Paulo',
    'Europe/London': 'London',
    'Europe/Paris': 'Paris',
    'Europe/Berlin': 'Berlin',
    'Africa/Cairo': 'Cairo',
    'Asia/Dubai': 'Dubai',
    'Asia/Kolkata': 'Mumbai',
    'Asia/Singapore': 'Singapore',
    'Asia/Tokyo': 'Tokyo',
    'Asia/Shanghai': 'Shanghai',
    'Australia/Sydney': 'Sydney',
    UTC: 'UTC',
  };
  const clocks = document.getElementById('clocks');
  const locale = blancI18n.formatLocale();
  const clockFormat = (zone) => new Intl.DateTimeFormat(locale, {
    timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false,
  });
  const todayFormat = new Intl.DateTimeFormat(locale, {
    month: 'short', day: 'numeric', weekday: 'long',
  });
  const localDate = document.getElementById('wcLocalDate');
  if (localDate) localDate.textContent = todayFormat.format(new Date());
  const clockForm = document.getElementById('clockForm');
  const clockZone = document.getElementById('clockZone');
  const CLOCK_STORAGE_KEY = 'gupta.worldclock.cities';

  const loadZones = () => {
    try {
      const parsed = JSON.parse(localStorage.getItem(CLOCK_STORAGE_KEY) || '[]');
      return Array.isArray(parsed) ? parsed.filter((zone) => CLOCK_ZONES[zone]) : [];
    } catch {
      return [];
    }
  };
  const saveZones = (zones) => {
    try { localStorage.setItem(CLOCK_STORAGE_KEY, JSON.stringify(zones)); } catch {}
  };

  if (clockZone) {
    for (const [zone, name] of Object.entries(CLOCK_ZONES)) {
      const option = document.createElement('option');
      option.value = zone;
      option.textContent = name;
      clockZone.append(option);
    }
  }
  clockForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    const zone = clockZone?.value;
    if (!zone || !CLOCK_ZONES[zone]) return;
    const zones = loadZones();
    if (!zones.includes(zone)) zones.push(zone);
    saveZones(zones);
    renderClocks();
  });

  function renderClocks() {
    if (!clocks) return;
    const zones = loadZones();
    clocks.replaceChildren();
    zones.forEach((zone, index) => {
      const row = document.createElement('div');
      row.className = 'weather-clock-row';
      row.style.setProperty('--i', String(index));
      const name = document.createElement('span');
      name.className = 'weather-clock-name';
      name.textContent = CLOCK_ZONES[zone];
      const time = document.createElement('span');
      time.className = 'weather-clock-time';
      time.textContent = clockFormat(zone).format(new Date());
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'wx-clock-remove';
      remove.textContent = '×';
      remove.title = `Remove ${CLOCK_ZONES[zone]}`;
      remove.addEventListener('click', () => {
        saveZones(loadZones().filter((item) => item !== zone));
        renderClocks();
      });
      row.append(name, time, remove);
      clocks.append(row);
    });
  }
  renderClocks();
  setInterval(renderClocks, 30000);
})();
