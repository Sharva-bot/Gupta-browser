import * as pdfjsLib from './pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.mjs', import.meta.url).href;

const STORAGE_PREFIX = 'gupta-pdf-annotations:';
const TOOLS = new Set(['select', 'highlight', 'underline', 'note', 'draw', 'text']);
const COLORS = new Set(['#eab308', '#22c55e', '#3b82f6', '#ef4444']);
const TOOL_KEYS = { v: 'select', h: 'highlight', u: 'underline', n: 'note', d: 'draw', t: 'text' };
const MIN_SCALE = 0.25;
const MAX_SCALE = 6;

// How the next page render should be introduced. Set by the control that
// triggers a render and consumed once inside renderCurrentPage().
let pageTransition = 'init';
const ENTER_CLASSES = {
  next: 'enter-next',
  prev: 'enter-prev',
  jump: 'enter-jump',
  zoom: 'enter-zoom',
  rotate: 'enter-rotate',
  update: 'enter-update',
};

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = {
  pdf: null,
  docId: '',
  docName: 'document',
  fingerprint: '',
  page: 1,
  scale: 1,
  rotation: 0,
  tool: 'select',
  color: '#eab308',
  annotations: [],
  selected: null,
  overlay: null,
  renderTask: null,
};

const byId = (id) => document.getElementById(id);
const stage = byId('stage');
const list = byId('annotationsList');
const status = byId('saveStatus');

function setStatus(text) {
  status.textContent = text;
}

let statusTimer = 0;
function flashStatus(text) {
  setStatus(text);
  status.classList.remove('is-flash');
  void status.offsetWidth;
  status.classList.add('is-flash');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    const count = state.annotations.length;
    setStatus(`${count} annotation${count === 1 ? '' : 's'}`);
  }, 2600);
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
    rotation: state.rotation,
    color: state.color,
    createdAt: Date.now(),
  };
  state.annotations.push(item);
  state.selected = item.id;
  saveAnnotations();
  renderOverlayAnnotations();
  renderList();
}

function updateAnnotation(id, patch) {
  const item = state.annotations.find((candidate) => candidate.id === id);
  if (!item) return;
  Object.assign(item, patch);
  saveAnnotations();
  renderOverlayAnnotations();
  renderList();
}

function removeAnnotation(id) {
  state.annotations = state.annotations.filter((item) => item.id !== id);
  if (state.selected === id) state.selected = null;
  saveAnnotations();
  renderOverlayAnnotations();
  renderList();
}

function pointsAttribute(points) {
  return (points || [])
    .map((point) => `${Math.max(0, Math.min(100, point.x * 100))},${Math.max(0, Math.min(100, point.y * 100))}`)
    .join(' ');
}

function svgFor(annotation) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  const polyline = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  polyline.setAttribute('points', pointsAttribute(annotation.points));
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
    renderOverlayAnnotations();
    renderList();
  });
  element.addEventListener('dblclick', (event) => {
    if (state.tool !== 'select') return;
    event.stopPropagation();
    if (annotation.type !== 'note' && annotation.type !== 'text') return;
    openEditor(box, (text) => updateAnnotation(annotation.id, { text }), annotation.text || '');
  });
  return element;
}

function renderAnnotations(overlay) {
  for (const annotation of state.annotations) {
    if (annotation.page === state.page) overlay.append(annotationElement(annotation));
  }
}

// Repaint only the annotation layer of the page already on screen. Adding,
// moving or deleting a mark never needs the PDF page re-rasterised or its text
// layer rebuilt, so keep the canvas and DOM intact and swap just the marks.
function renderOverlayAnnotations() {
  const overlay = state.overlay;
  if (!overlay) return;
  for (const element of overlay.querySelectorAll('.pdf-annotation')) element.remove();
  renderAnnotations(overlay);
}

let listRenderKey = '';

function renderList() {
  list.replaceChildren();
  const key = state.annotations.map((annotation) => annotation.id).join(',');
  const animate = key !== listRenderKey;
  listRenderKey = key;
  if (!state.annotations.length) {
    const empty = document.createElement('p');
    empty.className = 'pdf-panel-empty';
    empty.textContent = 'No annotations yet.';
    list.append(empty);
    return;
  }
  for (const [index, annotation] of state.annotations.entries()) {
    const row = document.createElement('div');
    row.className = `pdf-panel-item${annotation.id === state.selected ? ' is-current' : ''}`;
    if (animate) {
      row.classList.add('pdf-panel-item--enter');
      row.style.setProperty('--i', String(Math.min(index, 10)));
    }
    const main = document.createElement('div');
    main.className = 'pdf-panel-item-main';
    const title = document.createElement('strong');
    title.textContent = `${annotation.type} · page ${annotation.page}`;
    const detail = document.createElement('span');
    detail.textContent = annotation.text || (annotation.type === 'draw' ? 'Freehand mark' : 'Drag placement');
    main.append(title, detail);
    main.addEventListener('click', () => {
      const pageChanged = annotation.page !== state.page;
      state.page = annotation.page;
      state.selected = annotation.id;
      if (pageChanged) {
        pageTransition = 'jump';
        renderCurrentPage().catch(() => {});
      } else {
        renderOverlayAnnotations();
      }
      renderList();
    });
    main.addEventListener('dblclick', () => {
      if (annotation.type !== 'note' && annotation.type !== 'text') return;
      const pageChanged = annotation.page !== state.page;
      state.page = annotation.page;
      state.selected = annotation.id;
      if (pageChanged) {
        pageTransition = 'jump';
        renderCurrentPage().catch(() => {});
      } else {
        renderOverlayAnnotations();
      }
      openEditor(annotationBox(annotation), (text) => updateAnnotation(annotation.id, { text }), annotation.text || '');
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

let editorElement = null;

function closeEditor() {
  if (!editorElement) return;
  editorElement.remove();
  editorElement = null;
}

function openEditor(point, onCommit, initial = '') {
  closeEditor();
  const overlay = state.overlay;
  if (!overlay) return;
  const editor = document.createElement('div');
  editor.className = 'pdf-inline-editor';
  editor.style.left = `${Math.max(0, Math.min(64, point.x * 100))}%`;
  editor.style.top = `${Math.max(0, Math.min(74, point.y * 100))}%`;

  const input = document.createElement('textarea');
  input.value = initial;
  input.placeholder = 'Write a note…';
  input.rows = 2;

  const actions = document.createElement('div');
  actions.className = 'pdf-inline-editor-actions';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Cancel';
  const save = document.createElement('button');
  save.type = 'button';
  save.className = 'pdf-editor-save';
  save.textContent = 'Save';
  actions.append(cancel, save);
  editor.append(input, actions);
  overlay.append(editor);
  editorElement = editor;

  let done = false;
  const finish = (commit) => {
    if (done) return;
    done = true;
    const text = input.value.trim();
    closeEditor();
    if (commit && text) onCommit(text);
  };
  save.addEventListener('click', () => finish(true));
  cancel.addEventListener('click', () => finish(false));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      finish(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      finish(false);
    }
  });
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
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
  let draftPolyline = null;
  let draftFrame = 0;

  const paintDraft = () => {
    draftFrame = 0;
    if (!draft || !draftElement) return;
    if (draft.type === 'draw') {
      if (draftPolyline) draftPolyline.setAttribute('points', pointsAttribute(draft.points));
      return;
    }
    const box = draft.rect;
    draftElement.style.left = `${box.x * 100}%`;
    draftElement.style.top = `${box.y * 100}%`;
    draftElement.style.width = `${box.w * 100}%`;
    draftElement.style.height = `${box.h * 100}%`;
  };

  const scheduleDraftPaint = () => {
    if (draftFrame) return;
    draftFrame = requestAnimationFrame(paintDraft);
  };

  const finish = () => {
    if (draftFrame) {
      cancelAnimationFrame(draftFrame);
      draftFrame = 0;
    }
    if (!draft) return;
    if (draft.type === 'draw' && draft.points.length > 1) {
      addAnnotation({ type: 'draw', points: draft.points });
    } else if ((draft.type === 'highlight' || draft.type === 'underline') && draft.rect.w > 0.005 && draft.rect.h > 0.005) {
      addAnnotation({ type: draft.type, rect: draft.rect });
    }
    draft = null;
    draftElement?.remove();
    draftElement = null;
    draftPolyline = null;
  };

  overlay.addEventListener('pointerdown', (event) => {
    if (event.target.closest('.pdf-inline-editor')) return;
    if (state.tool === 'select' || state.tool === 'note' || state.tool === 'text') return;
    closeEditor();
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
    if (state.tool === 'draw') {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 100 100');
      svg.setAttribute('preserveAspectRatio', 'none');
      draftPolyline = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      draftPolyline.setAttribute('fill', 'none');
      draftPolyline.setAttribute('stroke', state.color);
      draftPolyline.setAttribute('stroke-width', '0.6');
      draftPolyline.setAttribute('stroke-linecap', 'round');
      draftPolyline.setAttribute('stroke-linejoin', 'round');
      svg.append(draftPolyline);
      draftElement.append(svg);
    }
    overlay.append(draftElement);
    event.preventDefault();
  });

  overlay.addEventListener('pointermove', (event) => {
    if (!draft) return;
    const point = pointFrom(event);
    if (draft.type === 'draw') {
      draft.points.push(point);
    } else {
      draft.rect = {
        x: Math.min(draft.start.x, point.x),
        y: Math.min(draft.start.y, point.y),
        w: Math.abs(point.x - draft.start.x),
        h: Math.abs(point.y - draft.start.y),
      };
    }
    scheduleDraftPaint();
  });

  overlay.addEventListener('pointerup', finish);
  overlay.addEventListener('pointercancel', finish);

  overlay.addEventListener('click', (event) => {
    if (event.target.closest('.pdf-inline-editor')) return;
    if (state.tool !== 'note' && state.tool !== 'text') return;
    const point = pointFrom(event);
    const rect = {
      x: Math.min(point.x, 0.72),
      y: Math.min(point.y, 0.72),
      w: state.tool === 'note' ? 0.035 : 0.2,
      h: state.tool === 'note' ? 0.035 : 0.08,
    };
    openEditor(rect, (text) => addAnnotation({ type: state.tool, text, rect }));
  });
}

async function renderTextLayer(page, viewport, wrapper) {
  const container = document.createElement('div');
  container.className = 'pdf-text-layer';
  container.style.setProperty('--total-scale-factor', String(viewport.scale));
  wrapper.append(container);
  try {
    const layer = new pdfjsLib.TextLayer({
      textContentSource: page.streamTextContent(),
      container,
      viewport,
    });
    await layer.render();
  } catch {
    container.remove();
  }
}

async function renderCurrentPage() {
  if (!state.pdf) return;
  const current = state.pdf;
  const pageNumber = state.page;
  const transition = pageTransition;
  pageTransition = 'init';
  // Rapid zoom/page flips start renders faster than pdf.js finishes them.
  // Cancel the in-flight task so stale work stops competing for the main thread.
  if (state.renderTask) {
    try { state.renderTask.cancel(); } catch { /* already settled */ }
    state.renderTask = null;
  }
  const page = await current.getPage(pageNumber);
  const viewport = page.getViewport({ scale: state.scale, rotation: state.rotation });
  const ratio = Math.min(2, window.devicePixelRatio || 1);

  const wrapper = document.createElement('div');
  wrapper.className = `pdf-page tool-${state.tool}`;
  const enterClass = ENTER_CLASSES[transition];
  if (enterClass) wrapper.classList.add(enterClass);
  wrapper.classList.add('is-loading');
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
  closeEditor();
  state.overlay = overlay;
  stage.replaceChildren(wrapper);
  if (transition === 'next' || transition === 'prev' || transition === 'jump') {
    stage.scrollTop = 0;
    stage.scrollLeft = 0;
  }
  const renderTask = page.render({
    canvasContext: canvas.getContext('2d'),
    viewport,
    transform: [ratio, 0, 0, ratio, 0, 0],
  });
  state.renderTask = renderTask;
  try {
    await renderTask.promise;
  } catch (error) {
    if (error && error.name === 'RenderingCancelledException') return;
    throw error;
  }
  if (state.renderTask === renderTask) state.renderTask = null;
  if (state.pdf !== current || state.page !== pageNumber) return;
  wrapper.classList.remove('is-loading');

  const textPromise = renderTextLayer(page, viewport, wrapper);
  renderAnnotations(overlay);
  wireOverlay(overlay);

  byId('pageInput').value = String(state.page);
  byId('pageInput').max = String(current.numPages);
  byId('pageTotal').textContent = String(current.numPages);
  byId('zoomLabel').textContent = `${Math.round(state.scale * 100)}%`;
  byId('prevPage').disabled = state.page <= 1;
  byId('nextPage').disabled = state.page >= current.numPages;

  await textPromise.catch(() => {});
}

function renderPage(number) {
  if (!state.pdf) return;
  const target = Math.max(1, Math.min(state.pdf.numPages, number));
  pageTransition = target > state.page ? 'next' : target < state.page ? 'prev' : 'jump';
  state.page = target;
  renderCurrentPage().catch((error) => setStatus(`Could not render page: ${error.message}`));
}

function clampScale(value) {
  return Math.max(MIN_SCALE, Math.min(MAX_SCALE, value));
}

function setZoom(value) {
  state.scale = clampScale(Math.round(value * 100) / 100);
  pageTransition = 'zoom';
  renderCurrentPage().catch(() => setStatus('Could not zoom'));
}

async function applyFit(mode) {
  if (!state.pdf) return;
  try {
    const current = state.pdf;
    const page = await current.getPage(state.page);
    const viewport = page.getViewport({ scale: 1, rotation: state.rotation });
    const width = Math.max(160, stage.clientWidth - 36);
    const height = Math.max(160, stage.clientHeight - 36);
    const byWidth = width / viewport.width;
    const scale = mode === 'width' ? byWidth : Math.min(byWidth, height / viewport.height);
    if (state.pdf !== current) return;
    state.scale = clampScale(scale);
    pageTransition = 'zoom';
    await renderCurrentPage();
  } catch {
    setStatus('Could not fit page');
  }
}

function setRotation(delta) {
  state.rotation = (state.rotation + delta + 360) % 360;
  pageTransition = 'rotate';
  renderCurrentPage().catch(() => setStatus('Could not rotate page'));
}

async function downloadDocument() {
  if (!state.docId) return;
  try {
    const documentUrl = new URL(`./document/${encodeURIComponent(state.docId)}`, location.href);
    const response = await fetch(documentUrl);
    if (!response.ok) throw new Error('Document is no longer available');
    const blob = await response.blob();
    const link = document.createElement('a');
    const objectUrl = URL.createObjectURL(blob);
    link.href = objectUrl;
    link.download = `${state.docName}.pdf`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
    flashStatus('Download started');
  } catch (error) {
    setStatus(`Download failed: ${error.message}`);
  }
}

function showError(message) {
  const error = document.createElement('div');
  error.className = 'pdf-error';
  error.textContent = message;
  stage.replaceChildren(error);
}

// Switching tools only changes the active cursor and hit-testing class on the
// page already on screen — it must never re-rasterise the PDF or rebuild the
// text layer, which is what renderCurrentPage() would do.
function applyToolClasses() {
  for (const target of [stage.querySelector('.pdf-page'), stage.querySelector('.pdf-overlay')]) {
    if (!target) continue;
    for (const name of TOOLS) target.classList.remove(`tool-${name}`);
    target.classList.add(`tool-${state.tool}`);
  }
}

function setTool(tool) {
  if (!TOOLS.has(tool) || state.tool === tool) return;
  state.tool = tool;
  for (const candidate of document.querySelectorAll('[data-tool]')) {
    const active = candidate.dataset.tool === tool;
    candidate.classList.toggle('is-active', active);
    candidate.setAttribute('aria-pressed', String(active));
  }
  applyToolClasses();
}

function spawnRipple(button, event) {
  if (prefersReducedMotion()) return;
  const rect = button.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const size = Math.max(rect.width, rect.height) * 1.8;
  const ripple = document.createElement('span');
  ripple.className = 'pdf-ripple';
  ripple.style.width = `${size}px`;
  ripple.style.height = `${size}px`;
  ripple.style.left = `${event.clientX - rect.left}px`;
  ripple.style.top = `${event.clientY - rect.top}px`;
  button.append(ripple);
  ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
  setTimeout(() => ripple.remove(), 700);
}

function wireControls() {
  const back = byId('pdfBack');
  back.hidden = window.history.length <= 1;
  back.addEventListener('click', () => window.history.back());
  byId('docName').textContent = state.docName === 'document' ? '' : `${state.docName}.pdf`;

  byId('prevPage').addEventListener('click', () => renderPage(state.page - 1));
  byId('nextPage').addEventListener('click', () => renderPage(state.page + 1));
  byId('pageInput').addEventListener('change', () => {
    const value = Number.parseInt(byId('pageInput').value, 10);
    if (Number.isFinite(value)) renderPage(value);
    else byId('pageInput').value = String(state.page);
  });
  byId('zoomOut').addEventListener('click', () => setZoom(state.scale - 0.1));
  byId('zoomIn').addEventListener('click', () => setZoom(state.scale + 0.1));
  byId('zoomLabel').addEventListener('click', () => setZoom(1));
  byId('fitWidth').addEventListener('click', () => void applyFit('width'));
  byId('fitPage').addEventListener('click', () => void applyFit('page'));
  byId('rotateLeft').addEventListener('click', () => setRotation(-90));
  byId('rotateRight').addEventListener('click', () => setRotation(90));
  byId('downloadPdf').addEventListener('click', () => void downloadDocument());

  for (const button of document.querySelectorAll('[data-tool]')) {
    button.addEventListener('click', () => setTool(button.dataset.tool));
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

  document.addEventListener('pointerdown', (event) => {
    const button = event.target.closest('.pdf-btn, .pdf-tool');
    if (!button || button.disabled) return;
    spawnRipple(button, event);
  });

  byId('clearAll').addEventListener('click', () => {
    if (!state.annotations.length) return;
    if (!window.confirm('Remove all annotations on this document?')) return;
    state.annotations = [];
    state.selected = null;
    saveAnnotations();
    renderOverlayAnnotations();
    renderList();
  });

  document.addEventListener('keydown', (event) => {
    const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
    const modifier = event.ctrlKey || event.metaKey;
    if (modifier && event.key.toLowerCase() === 's') {
      event.preventDefault();
      saveAnnotations();
      return;
    }
    if (typing) return;
    if (event.altKey && event.key === 'ArrowLeft' && window.history.length > 1) {
      event.preventDefault();
      window.history.back();
    } else if (modifier && (event.key === '0' || event.key === ')')) {
      event.preventDefault();
      setZoom(1);
    } else if (modifier && (event.key === '=' || event.key === '+')) {
      event.preventDefault();
      setZoom(state.scale + 0.1);
    } else if (modifier && event.key === '-') {
      event.preventDefault();
      setZoom(state.scale - 0.1);
    } else if (event.key === 'ArrowRight' || event.key === 'PageDown') {
      event.preventDefault();
      renderPage(state.page + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
      event.preventDefault();
      renderPage(state.page - 1);
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      if (state.selected) {
        event.preventDefault();
        removeAnnotation(state.selected);
      }
    } else if (event.key === 'Escape') {
      if (editorElement) {
        closeEditor();
        return;
      }
      state.selected = null;
      renderOverlayAnnotations();
      renderList();
    } else if (!modifier && TOOL_KEYS[event.key.toLowerCase()]) {
      setTool(TOOL_KEYS[event.key.toLowerCase()]);
    }
  });

  window.addEventListener('resize', () => {
    clearTimeout(window.__pdfResizeTimer);
    window.__pdfResizeTimer = setTimeout(() => {
      if (!state.pdf) return;
      pageTransition = 'update';
      renderCurrentPage().catch(() => {});
    }, 180);
  });
}

async function boot() {
  const params = new URLSearchParams(location.search);
  if (params.has('private')) document.documentElement.dataset.theme = 'private';
  const requestedName = params.get('name') || '';
  state.docName = requestedName.replace(/[^\w.\- ]/g, '').slice(0, 120) || 'document';
  wireControls();
  const id = params.get('id');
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
