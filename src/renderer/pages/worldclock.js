(async () => {
  const STORAGE_KEY = 'gupta.worldclock.cities';
  const CITIES = [
    { zone: 'America/New_York', name: 'New York' },
    { zone: 'America/Los_Angeles', name: 'Los Angeles' },
    { zone: 'America/Sao_Paulo', name: 'São Paulo' },
    { zone: 'Europe/London', name: 'London' },
    { zone: 'Europe/Paris', name: 'Paris' },
    { zone: 'Europe/Berlin', name: 'Berlin' },
    { zone: 'Africa/Cairo', name: 'Cairo' },
    { zone: 'Asia/Dubai', name: 'Dubai' },
    { zone: 'Asia/Kolkata', name: 'Mumbai' },
    { zone: 'Asia/Singapore', name: 'Singapore' },
    { zone: 'Asia/Tokyo', name: 'Tokyo' },
    { zone: 'Asia/Shanghai', name: 'Shanghai' },
    { zone: 'Australia/Sydney', name: 'Sydney' },
    { zone: 'UTC', name: 'UTC' },
  ];
  const byZone = new Map(CITIES.map((city) => [city.zone, city.name]));
  const locale = blancI18n.formatLocale();
  const form = document.getElementById('addForm');
  const select = document.getElementById('city');
  const list = document.getElementById('list');
  const empty = document.getElementById('empty');
  const localTime = document.getElementById('wcLocalTime');
  const localDate = document.getElementById('wcLocalDate');

  const timeFormat = (zone) => new Intl.DateTimeFormat(locale, {
    timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });
  const dateFormat = (zone) => new Intl.DateTimeFormat(locale, {
    timeZone: zone, month: 'short', day: 'numeric', weekday: 'short',
  });

  function load() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(parsed) ? parsed.filter((zone) => byZone.has(zone)) : [];
    } catch {
      return [];
    }
  }

  function save(zones) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(zones)); } catch {}
  }

  for (const city of CITIES) {
    const option = document.createElement('option');
    option.value = city.zone;
    option.textContent = `${city.name} (${city.zone})`;
    select.append(option);
  }

  function render() {
    const now = new Date();
    localTime.textContent = timeFormat(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC').format(now);
    localDate.textContent = dateFormat(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC').format(now);
    const zones = load();
    list.replaceChildren();
    empty.hidden = zones.length > 0;
    for (const zone of zones) {
      const row = document.createElement('li');
      row.className = 'wc-row';
      const city = document.createElement('div');
      const name = document.createElement('div');
      name.className = 'wc-city';
      name.dataset.i18nIgnore = '';
      name.textContent = byZone.get(zone) || zone;
      const zoneLabel = document.createElement('div');
      zoneLabel.className = 'wc-zone';
      zoneLabel.dataset.i18nIgnore = '';
      zoneLabel.textContent = zone;
      city.append(name, zoneLabel);
      const clock = document.createElement('div');
      clock.className = 'wc-clock';
      clock.textContent = timeFormat(zone).format(now);
      const date = document.createElement('div');
      date.className = 'wc-date-small';
      date.textContent = dateFormat(zone).format(now);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'todo-delete';
      remove.textContent = '×';
      remove.setAttribute('aria-label', 'Remove city');
      remove.addEventListener('click', () => {
        save(load().filter((item) => item !== zone));
        render();
      });
      row.append(city, clock, date, remove);
      list.append(row);
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const zone = select.value;
    if (!byZone.has(zone)) return;
    const zones = load();
    if (!zones.includes(zone)) zones.push(zone);
    save(zones);
    render();
  });

  setInterval(render, 1000);
  render();
})();
