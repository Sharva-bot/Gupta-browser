(() => {
  'use strict';
  const palette = ['#b87b3e', '#6f8f72', '#7d74a6', '#b87070', '#5f8fa3', '#a98a4e', '#8c6b8f'];
  const nav = document.getElementById('transferNav');
  const analytics = document.getElementById('transferAnalytics');
  const downloadList = document.getElementById('list');
  const uploadList = document.getElementById('uploadList');
  const clearUploadsButton = document.getElementById('clearUploads');
  if (!nav || !analytics || !downloadList || !uploadList) return;
  if (clearUploadsButton) clearUploadsButton.textContent = 'Clear uploads';

  let tab = 'downloads';
  let downloads = [];
  let uploads = [];
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  function typeOf(filename = '') {
    const ext = String(filename).split('.').pop().toLowerCase();
    const known = {
      pdf: 'PDF', doc: 'Document', docx: 'Document', txt: 'Document', csv: 'Spreadsheet',
      xls: 'Spreadsheet', xlsx: 'Spreadsheet', png: 'Image', jpg: 'Image', jpeg: 'Image',
      webp: 'Image', gif: 'Image', mp4: 'Video', mov: 'Video', mp3: 'Audio',
      zip: 'Archive', rar: 'Archive', json: 'Data',
    };
    return known[ext] || (ext.length >= 1 && ext.length <= 6 ? ext.toUpperCase() : 'Other');
  }

  function hourLabel(timestamp) {
    const hour = new Date(Number(timestamp) || 0).getHours();
    if (hour >= 6 && hour < 12) return 'Morning';
    if (hour >= 12 && hour < 18) return 'Afternoon';
    if (hour >= 18) return 'Evening';
    return 'Night';
  }

  function renderChart(items) {
    const counts = new Map();
    for (const item of items) {
      const key = typeOf(item.filename || item.fileType);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const entries = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((sum, entry) => sum + entry[1], 0);
    const chart = el('div', 'donut');
    if (!total) {
      chart.style.background = 'var(--border, #d8d0c0)';
    } else {
      let cursor = 0;
      const stops = entries.map(([, count], index) => {
        const start = cursor;
        cursor += (count / total) * 100;
        const color = palette[index % palette.length];
        return `${color} ${start}% ${cursor}%`;
      });
      chart.style.background = `conic-gradient(${stops.join(', ')})`;
    }
    chart.append(el('span', 'donut-label', String(total)));

    const legend = el('div', 'donut-legend');
    entries.slice(0, 6).forEach(([name, count], index) => {
      const row = el('div', 'legend-row');
      const dot = el('span', 'legend-dot');
      dot.style.background = palette[index % palette.length];
      row.append(dot, el('span', 'legend-name', name), el('span', 'legend-pct', `${Math.round((count / total) * 100)}%`));
      legend.append(row);
    });
    return { chart, legend, entries, total };
  }

  function renderAnalytics(items) {
    analytics.replaceChildren();
    const { chart, legend, entries, total } = renderChart(items);
    const summary = el('div', 'transfer-summary');
    const cards = [
      ['Files', String(total)],
      ['File types', String(entries.length)],
      ['Top type', entries[0] ? `${entries[0][0]} ${Math.round((entries[0][1] / total) * 100)}%` : '—'],
    ];
    for (const [label, value] of cards) {
      const card = el('div', 'summary-card');
      card.append(el('span', 'summary-value', value), el('span', 'summary-label', label));
      summary.append(card);
    }
    analytics.append(summary);

    const chartSection = el('section', 'chart-section');
    chartSection.append(el('h2', '', 'File types'), el('div', 'chart-row'));
    chartSection.querySelector('.chart-row').append(chart, legend);
    analytics.append(chartSection);

    const siteCounts = new Map();
    const hourCounts = new Map();
    for (const item of items) {
      const site = item.site || 'unknown';
      siteCounts.set(site, (siteCounts.get(site) || 0) + 1);
      const label = hourLabel(item.startedAt || item.finishedAt);
      hourCounts.set(label, (hourCounts.get(label) || 0) + 1);
    }
    const sites = el('section', 'transfer-sites');
    sites.append(el('h2', '', 'Sites'));
    const siteRows = [...siteCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (!siteRows.length) sites.append(el('p', 'transfer-empty', 'No sites yet.'));
    for (const [site, count] of siteRows) {
      const row = el('div', 'site-row');
      row.append(el('span', '', site), el('span', '', String(count)));
      sites.append(row);
    }
    analytics.append(sites);

    const hours = el('section', 'transfer-hours');
    hours.append(el('h2', '', 'Time of day'));
    for (const label of ['Morning', 'Afternoon', 'Evening', 'Night']) {
      const count = hourCounts.get(label) || 0;
      const row = el('div', 'hour-row');
      const bar = el('div', 'hour-bar');
      bar.style.width = `${total ? Math.round((count / total) * 100) : 0}%`;
      row.append(el('span', '', label), bar, el('span', '', String(count)));
      hours.append(row);
    }
    analytics.append(hours);
  }

  function renderUploadRows(items) {
    uploadList.replaceChildren();
    if (!items.length) {
      uploadList.append(el('div', 'empty', 'No uploads yet.'));
      return;
    }
    for (const item of items) {
      const row = el('div', 'row');
      row.dataset.state = item.state;
      const main = el('div', 'main');
      const title = el('div', 'title file-name', item.filename);
      title.title = item.filename;
      const url = el('div', 'url', item.site);
      main.append(title, url);
      const meta = el('div', 'meta', `${item.state} · ${typeOf(item.filename)}`);
      row.append(main, meta);
      uploadList.append(row);
    }
  }

  function renderNav() {
    nav.replaceChildren();
    for (const [id, label] of [['downloads', 'Downloads'], ['uploads', 'Uploads']]) {
      const button = el('button', id === tab ? 'is-active' : '', label);
      button.type = 'button';
      button.addEventListener('click', () => {
        tab = id;
        renderNav();
        render();
      });
      nav.append(button);
    }
  }

  function render() {
    const items = tab === 'downloads' ? downloads : uploads;
    renderAnalytics(items);
    downloadList.hidden = tab !== 'downloads';
    uploadList.hidden = tab !== 'uploads';
    clearUploadsButton.hidden = tab !== 'uploads';
    if (tab === 'uploads') renderUploadRows(uploads);
  }

  clearUploadsButton?.addEventListener('click', async () => {
    await window.bowserPages.uploads.clear();
    uploads = await window.bowserPages.uploads.list();
    render();
  });

  window.blancTransferAnalytics = {
    update(nextDownloads, nextUploads) {
      downloads = Array.isArray(nextDownloads) ? nextDownloads : [];
      uploads = Array.isArray(nextUploads) ? nextUploads : [];
      render();
    },
    async refreshUploads() {
      uploads = await window.bowserPages.uploads.list().catch(() => []);
      render();
    },
  };
  renderNav();
})();
