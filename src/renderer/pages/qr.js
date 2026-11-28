(async () => {
  const { t } = blancI18n;
  const qrApi = window.bowserPages.qr;
  const canvas = document.getElementById('qrCanvas');
  const layout = document.getElementById('qrLayout');
  const empty = document.getElementById('qrEmpty');
  const hostEl = document.getElementById('qrHost');
  const urlEl = document.getElementById('qrUrl');
  const copyBtn = document.getElementById('qrCopy');
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const rawUrl = (new URLSearchParams(window.location.search).get('url') || '').trim();

  // Collapse every horizontal run of dark modules into one path segment: a
  // 177x177 matrix would otherwise be tens of thousands of <rect> nodes.
  function runPath(modules, size) {
    const parts = [];
    for (let row = 0; row < size; row += 1) {
      let col = 0;
      while (col < size) {
        if (!modules[row][col]) {
          col += 1;
          continue;
        }
        const start = col;
        while (col < size && modules[row][col]) col += 1;
        parts.push(`M${start} ${row}h${col - start}v1h-${start - col}z`);
      }
    }
    return parts.join('');
  }

  function draw(matrix) {
    const { size, modules } = matrix;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('focusable', 'false');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', runPath(modules, size));
    path.setAttribute('fill', '#0e0e0e');
    svg.append(path);
    canvas.replaceChildren(svg);
  }

  function showEmpty() {
    layout.hidden = true;
    empty.hidden = false;
  }

  function hostOf(url) {
    try {
      return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      return '';
    }
  }

  if (!rawUrl) {
    showEmpty();
    return;
  }

  let matrix = null;
  try {
    matrix = await qrApi.encode(rawUrl);
  } catch {
    matrix = null;
  }
  if (!matrix) {
    showEmpty();
    return;
  }

  draw(matrix);
  hostEl.textContent = hostOf(rawUrl) || rawUrl;
  urlEl.textContent = rawUrl;
  urlEl.title = rawUrl;
  layout.hidden = false;

  let resetTimer = null;
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(rawUrl);
    } catch {
      return;
    }
    copyBtn.textContent = t('qr.copied');
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
      copyBtn.textContent = t('qr.copy');
    }, 1600);
  });
})();
