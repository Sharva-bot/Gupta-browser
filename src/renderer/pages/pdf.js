import * as pdfjsLib from './pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.mjs', import.meta.url).href;

const STORAGE_PREFIX = 'gupta-pdf-annotations:';
const TOOLS = new Set(['select', 'highlight', 'underline', 'note', 'draw', 'text']);
const COLORS = new Set(['#eab308', '#22c55e', '#3b82f6', '#ef4444']);

const state = {
  pdf: null,
  docId: '',
  fingerprint: '',
  page: 1,
  scale: 1,
  tool: 'select',
  color: '#eab308',
  annotations: [],
  selected: null,
};

const byId = (id) => document.getElementById(id);
const stage = byId('stage');
const list = byId('annotationsList');
const status = byId('saveStatus');

function setStatus(text) {
  status.textContent = text;
}

function fingerprintOf(bytes) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return `${bytes.length.toString(16)}-${(hash >>> 0).toString(16)}`;
}

function loadAnnotations() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_PREFIX + state.fingerprint) || '[]');
    return Array.isArray(saved) ? saved.filter((item) => item && typeof item === 'object') : [];
  } catch {
    return [];
  }
}

function saveAnnotations() {
  try {
    localStorage.setItem(STORAGE_PREFIX + state.fingerprint, JSON.stringify(state.annotations));
    setStatus('Saved on this device');
  } catch {
    setStatus('Could not save annotations');
  }
}

function annotationBox(annotation) {
  if (annotation.type === 'draw' || !annotation.rect) {
    return { x: 0, y: 0, w: 1, h: 1 };
  }
  return annotation.rect;
}

function newId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function addAnnotation(annotation) {
  const item = {
    ...annotation,
    id: newId(),
    page: state.page,
    color: state.color,
    createdAt: Date.now(),
  };
  state.annotations.push(item);
  state.selected = item.id;
  saveAnnotations();
  renderCurrentPage();
  renderList();
}

function removeAnnotation(id) {
  state.annotations = state.annotations.filter((item) => item.id !== id);
  if (state.selected === id) state.selected = null;
  saveAnnotations();
  renderCurrentPage();
  renderList();
}

function svgFor(annotation) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  const points = (annotation.points || [])
    .map((point) => `${Math.max(0, Math.min(100, point.x * 100))},${Math.max(0, Math.min(100, point.y * 100))}`)
    .join(' ');
  const polyline = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  polyline.setAttribute('points', points);
  polyline.setAttribute('fill', 'none');
  polyline.setAttribute('stroke', annotation.color);
  polyline.setAttribute('stroke-width', '0.6');
  polyline.setAttribute('stroke-linecap', 'round');
  polyline.setAttribute('stroke-linejoin', 'round');
  svg.append(polyline);
  return svg;
}

function annotationElement(annotation) {
  const element = document.createElement('div');
  element.className = `pdf-annotation ${annotation.type}${state.selected === annotation.id ? ' is-selected' : ''}`;
  element.style.setProperty('--ann-color', annotation.color);
  element.dataset.id = annotation.id;
  element.title = annotation.text || annotation.type;
  const box = annotationBox(annotation);
  element.style.left = `${box.x * 100}%`;
  element.style.top = `${box.y * 100}%`;
  element.style.width = `${box.w * 100}%`;
  element.style.height = `${box.h * 100}%`;
  if (annotation.type === 'draw') {
    element.append(svgFor(annotation));
  } else if (annotation.type === 'note') {
    element.textContent = '✎';
  } else if (annotation.type === 'text') {
    element.textContent = annotation.text || 'Text';
  }
  element.addEventListener('pointerdown', (event) => {
    if (state.tool !== 'select') return;
    event.stopPropagation();
    state.selected = annotation.id;
    renderCurrentPage();
    renderList();
  });
  return element;
}

function renderAnnotations(overlay) {
  for (const annotation of state.annotations) {
    if (annotation.page === state.page) overlay.append(annotationElement(annotation));
  }
}

function renderList() {
  list.replaceChildren();
  if (!state.annotations.length) {
    const empty = document.createElement('p');
    empty.className = 'pdf-panel-empty';
    empty.textContent = 'No annotations yet.';
    list.append(empty);
    return;
  }
  for (const annotation of state.annotations) {
    const row = document.createElement('div');
    row.className = 'pdf-panel-item';
    const main = document.createElement('div');
    main.className = 'pdf-panel-item-main';
    const title = document.createElement('strong');
    title.textContent = `${annotation.type} · page ${annotation.page}`;
    const detail = document.createElement('span');
    detail.textContent = annotation.text || (annotation.type === 'draw' ? 'Freehand mark' : 'Drag placement');
    main.append(title, detail);
    main.addEventListener('click', () => {
      if (state.page !== annotation.page) renderPage(annotation.page);
      state.selected = annotation.id;
      renderCurrentPage();
      renderList();
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'pdf-panel-remove';
    remove.setAttribute('aria-label', `Remove ${annotation.type} annotation`);
    remove.textContent = '✕';
    remove.addEventListener('click', () => removeAnnotation(annotation.id));
    row.append(main, remove);
    list.append(row);
  }
}

function wireOverlay(overlay) {
  const pointFrom = (event) => {
    const rect = overlay.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
    };
  };

  let draft = null;
  let draftElement = null;

  const finish = () => {
    if (!draft) return;
    if (draft.type === 'draw' && draft.points.length > 1) {
      addAnnotation({ type: 'draw', points: draft.points });
    } else if ((draft.type === 'highlight' || draft.type === 'underline') && draft.rect.w > 0.005 && draft.rect.h > 0.005) {
      addAnnotation({ type: draft.type, rect: draft.rect });
    }
    draft = null;
    draftElement?.remove();
    draftElement = null;
  };

  overlay.addEventListener('pointerdown', (event) => {
    if (state.tool === 'select' || state.tool === 'note' || state.tool === 'text') return;
    const point = pointFrom(event);
    overlay.setPointerCapture(event.pointerId);
    draft = {
      type: state.tool,
      start: point,
      points: state.tool === 'draw' ? [point] : null,
      rect: { x: point.x, y: point.y, w: 0, h: 0 },
    };
    draftElement = document.createElement('div');
    draftElement.className = `pdf-draft${state.tool === 'draw' ? ' draw' : ''}`;
    draftElement.style.setProperty('--ann-color', state.color);
    overlay.append(draftElement);
    event.preventDefault();
  });

  overlay.addEventListener('pointermove', (event) => {
    if (!draft) return;
    const point = pointFrom(event);
    if (draft.type === 'draw') {
      draft.points.push(point);
      draftElement.replaceChildren(svgFor({ color: state.color, points: draft.points }));
      return;
    }
    draft.rect = {
      x: Math.min(draft.start.x, point.x),
      y: Math.min(draft.start.y, point.y),
      w: Math.abs(point.x - draft.start.x),
      h: Math.abs(point.y - draft.start.y),
    };
    const box = draft.rect;
    draftElement.style.left = `${box.x * 100}%`;
    draftElement.style.top = `${box.y * 100}%`;
    draftElement.style.width = `${box.w * 100}%`;
    draftElement.style.height = `${box.h * 100}%`;
  });

  overlay.addEventListener('pointerup', finish);
  overlay.addEventListener('pointercancel', finish);

  overlay.addEventListener('click', (event) => {
    if (state.tool !== 'note' && state.tool !== 'text') return;
    const point = pointFrom(event);
    const answer = window.prompt(
      state.tool === 'note' ? 'Note text' : 'Text box',
      '',
    );
    if (answer === null) return;
    addAnnotation({
      type: state.tool,
      text: answer.trim() || (state.tool === 'note' ? 'Note' : 'Text'),
      rect: {
        x: Math.min(point.x, 0.85),
        y: Math.min(point.y, 0.9),
        w: state.tool === 'note' ? 0.035 : 0.18,
        h: state.tool === 'note' ? 0.035 : 0.07,
      },
    });
  });
}

async function renderCurrentPage() {
  if (!state.pdf) return;
  const current = state.pdf;
  const pageNumber = state.page;
  const page = await current.getPage(pageNumber);
  const viewport = page.getViewport({ scale: state.scale });
  const ratio = Math.min(2, window.devicePixelRatio || 1);

  const wrapper = document.createElement('div');
  wrapper.className = 'pdf-page';
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width * ratio);
  canvas.height = Math.floor(viewport.height * ratio);
  canvas.style.width = `${viewport.width}px`;
  canvas.style.height = `${viewport.height}px`;
  wrapper.append(canvas);

  const overlay = document.createElement('div');
  overlay.className = `pdf-overlay tool-${state.tool}`;
  overlay.style.width = `${viewport.width}px`;
  overlay.style.height = `${viewport.height}px`;
  wrapper.append(overlay);

  if (state.pdf !== current || state.page !== pageNumber) return;
  stage.replaceChildren(wrapper);
  await page.render({
    canvasContext: canvas.getContext('2d'),
    viewport,
    transform: [ratio, 0, 0, ratio, 0, 0],
  }).promise;
  if (state.pdf !== current || state.page !== pageNumber) return;
  renderAnnotations(overlay);
  wireOverlay(overlay);
  byId('pageLabel').textContent = `Page ${state.page} of ${state.pdf.numPages}`;
  byId('zoomLabel').textContent = `${Math.round(state.scale * 100)}%`;
  byId('prevPage').disabled = state.page <= 1;
  byId('nextPage').disabled = state.page >= state.pdf.numPages;
}

function renderPage(number) {
  if (!state.pdf) return;
  state.page = Math.max(1, Math.min(state.pdf.numPages, number));
  renderCurrentPage().catch((error) => setStatus(`Could not render page: ${error.message}`));
}

function showError(message) {
  const error = document.createElement('div');
  error.className = 'pdf-error';
  error.textContent = message;
  stage.replaceChildren(error);
}

function wireControls() {
  byId('prevPage').addEventListener('click', () => renderPage(state.page - 1));
  byId('nextPage').addEventListener('click', () => renderPage(state.page + 1));
  byId('zoomOut').addEventListener('click', () => {
    state.scale = Math.max(0.5, Math.round((state.scale - 0.1) * 10) / 10);
    renderCurrentPage().catch(() => setStatus('Could not zoom'));
  });
  byId('zoomIn').addEventListener('click', () => {
    state.scale = Math.min(2.5, Math.round((state.scale + 0.1) * 10) / 10);
    renderCurrentPage().catch(() => setStatus('Could not zoom'));
  });

  for (const button of document.querySelectorAll('[data-tool]')) {
    button.addEventListener('click', () => {
      if (!TOOLS.has(button.dataset.tool)) return;
      state.tool = button.dataset.tool;
      for (const candidate of document.querySelectorAll('[data-tool]')) {
        const active = candidate === button;
        candidate.classList.toggle('is-active', active);
        candidate.setAttribute('aria-pressed', String(active));
      }
      renderCurrentPage().catch(() => setStatus('Could not update tool'));
    });
  }

  for (const button of document.querySelectorAll('[data-color]')) {
    button.addEventListener('click', () => {
      if (!COLORS.has(button.dataset.color)) return;
      state.color = button.dataset.color;
      for (const candidate of document.querySelectorAll('[data-color]')) {
        candidate.classList.toggle('is-active', candidate === button);
      }
    });
  }

  byId('clearAll').addEventListener('click', () => {
    if (!state.annotations.length) return;
    if (!window.confirm('Remove all annotations on this document?')) return;
    state.annotations = [];
    state.selected = null;
    saveAnnotations();
    renderCurrentPage().catch(() => setStatus('Could not update page'));
    renderList();
  });

  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      saveAnnotations();
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      if (state.selected) {
        event.preventDefault();
        removeAnnotation(state.selected);
      }
    } else if (event.key === 'Escape') {
      state.selected = null;
      renderCurrentPage().catch(() => {});
      renderList();
    }
  });
}

async function boot() {
  wireControls();
  const id = new URLSearchParams(location.search).get('id');
  if (!id || !/^[\w-]{1,64}$/.test(id)) {
    showError('Use File → Open PDF in Gupta to choose a document.');
    return;
  }

  try {
    setStatus('Opening PDF…');
    const documentUrl = new URL(`./document/${encodeURIComponent(id)}`, location.href);
    const response = await fetch(documentUrl);
    if (!response.ok) throw new Error('The document is no longer available. Open it again from File → Open PDF.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    state.docId = id;
    state.fingerprint = fingerprintOf(bytes);
    state.annotations = loadAnnotations();
    const task = pdfjsLib.getDocument({ data: bytes, isEvalSupported: false, useSystemFonts: true });
    state.pdf = await task.promise;
    renderList();
    await renderCurrentPage();
    setStatus(`${state.annotations.length} annotation${state.annotations.length === 1 ? '' : 's'}`);
  } catch (error) {
    showError(`Could not open this PDF: ${error.message}`);
    setStatus('');
  }
}

void boot();
