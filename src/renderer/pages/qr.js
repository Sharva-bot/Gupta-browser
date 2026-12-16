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

  const params = new URLSearchParams(window.location.search);
  if (params.has('private')) document.documentElement.dataset.theme = 'private';
  const rawUrl = (params.get('url') || '').trim();

  function isFinderCenter(row, col, size) {
    return (
      (row >= 2 && row <= 4 && col >= 2 && col <= 4)
      || (row >= 2 && row <= 4 && col >= size - 5 && col <= size - 3)
      || (row >= size - 5 && row <= size - 3 && col >= 2 && col <= 4)
    );
  }

  // Collapse every horizontal run of dark modules into one path segment: a
  // 177x177 matrix would otherwise be tens of thousands of <rect> nodes.
  // Finder centers render separately so they can carry the browser's accent
  // color while keeping the outer 7x7 finder rings in primary ink.
  function runPaths(modules, size) {
    const mainParts = [];
    const finderParts = [];
    for (let row = 0; row < size; row += 1) {
      let col = 0;
      while (col < size) {
        if (!modules[row][col]) {
          col += 1;
          continue;
        }
        const finder = isFinderCenter(row, col, size);
        const start = col;
        while (col < size && modules[row][col] && isFinderCenter(row, col, size) === finder) {
          col += 1;
        }
        const seg = `M${start} ${row}h${col - start}v1h-${col - start}z`;
        if (finder) finderParts.push(seg);
        else mainParts.push(seg);
      }
    }
    return { main: mainParts.join(''), finders: finderParts.join('') };
  }

  function draw(matrix) {
    const { size, modules } = matrix;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('focusable', 'false');
    const paths = runPaths(modules, size);
    const mainPath = document.createElementNS(SVG_NS, 'path');
    mainPath.setAttribute('class', 'qr-modules');
    mainPath.setAttribute('d', paths.main);
    svg.append(mainPath);
    if (paths.finders) {
      const finderPath = document.createElementNS(SVG_NS, 'path');
      finderPath.setAttribute('class', 'qr-finders');
      finderPath.setAttribute('d', paths.finders);
      svg.append(finderPath);
    }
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
