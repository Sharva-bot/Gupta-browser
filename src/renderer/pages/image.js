const stage = document.getElementById('stage');
const status = document.getElementById('saveStatus');
const canvas = document.createElement('canvas');
canvas.className = 'img-canvas';
const ctx = canvas.getContext('2d');

const MAX_LOAD_DIMENSION = 4096;
const MAX_HISTORY = 20;
const NEUTRAL = { brightness: 100, contrast: 100, saturation: 100 };

const state = {
  name: 'image',
  tool: 'select',
  history: [],
  index: -1,
  crop: null,
  drawing: false,
  preset: '',
};

const byId = (id) => document.getElementById(id);

function setStatus(text) {
  status.textContent = text;
}

function filterString() {
  const brightness = Number(byId('brightness').value);
  const contrast = Number(byId('contrast').value);
  const saturation = Number(byId('saturation').value);
  const parts = [];
  if (brightness !== NEUTRAL.brightness) parts.push(`brightness(${brightness}%)`);
  if (contrast !== NEUTRAL.contrast) parts.push(`contrast(${contrast}%)`);
  if (saturation !== NEUTRAL.saturation) parts.push(`saturate(${saturation}%)`);
  if (state.preset) parts.push(state.preset);
  return parts.length ? parts.join(' ') : 'none';
}

function refreshPreview() {
  canvas.style.filter = filterString();
}

function snapshot() {
  const url = canvas.toDataURL('image/png');
  state.history = state.history.slice(0, state.index + 1);
  state.history.push(url);
  if (state.history.length > MAX_HISTORY) state.history.shift();
  state.index = state.history.length - 1;
  updateHistoryButtons();
}

function restore(index) {
  if (index < 0 || index >= state.history.length) return;
  state.index = index;
  const image = new Image();
  image.onload = () => {
    if (state.index !== index) return;
    canvas.width = image.width;
    canvas.height = image.height;
    ctx.drawImage(image, 0, 0);
    clearCrop();
    syncSizeInputs();
    updateHistoryButtons();
  };
  image.src = state.history[index];
}

function updateHistoryButtons() {
  byId('undo').disabled = state.index <= 0;
  byId('redo').disabled = state.index >= state.history.length - 1;
}

function syncSizeInputs() {
  byId('resizeW').value = String(canvas.width);
  byId('resizeH').value = String(canvas.height);
}

function replaceCanvas(width, height, draw) {
  const temp = document.createElement('canvas');
  temp.width = width;
  temp.height = height;
  draw(temp.getContext('2d'));
  canvas.width = width;
  canvas.height = height;
  ctx.drawImage(temp, 0, 0);
  syncSizeInputs();
}

function showImage(bitmap) {
  const ratio = Math.min(1, MAX_LOAD_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * ratio));
  const height = Math.max(1, Math.round(bitmap.height * ratio));
  replaceCanvas(width, height, (target) => target.drawImage(bitmap, 0, 0, width, height));
  bitmap.close?.();
  state.history = [];
  state.index = -1;
  snapshot();
  setStatus(`${width} × ${height}`);
}

function clearCrop() {
  state.crop = null;
  document.querySelector('.img-crop')?.remove();
  byId('applyCrop').disabled = true;
}

function setTool(tool) {
  if (!['select', 'crop', 'draw', 'text'].includes(tool)) return;
  state.tool = tool;
  clearCrop();
  for (const button of document.querySelectorAll('[data-tool]')) {
    const active = button.dataset.tool === tool;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  const overlay = document.querySelector('.img-overlay');
  if (overlay) overlay.className = `img-overlay tool-${tool}`;
}

function pointerPoint(event) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  return {
    displayX: event.clientX - rect.left,
    displayY: event.clientY - rect.top,
    x: (event.clientX - rect.left) * scaleX,
    y: (event.clientY - rect.top) * scaleY,
    scaleX,
    scaleY,
  };
}

function wireOverlay(wrap) {
  const overlay = document.createElement('div');
  overlay.className = `img-overlay tool-${state.tool}`;
  wrap.append(overlay);

  let start = null;
  let cropBox = null;

  overlay.addEventListener('pointerdown', (event) => {
    const point = pointerPoint(event);
    if (state.tool === 'text') {
      const answer = window.prompt('Text to draw', '');
      if (answer) {
        ctx.save();
        ctx.fillStyle = byId('inkColor').value;
        ctx.font = `${Math.max(12, Math.round(canvas.width / 40))}px sans-serif`;
        ctx.fillText(answer.slice(0, 200), point.x, point.y);
        ctx.restore();
        snapshot();
        setStatus('Text added');
      }
      return;
    }
    if (state.tool === 'select') return;
    start = point;
    overlay.setPointerCapture(event.pointerId);
    if (state.tool === 'draw') {
      ctx.save();
      ctx.strokeStyle = byId('inkColor').value;
      ctx.lineWidth = Math.min(80, Math.max(1, Number(byId('brushSize').value) || 6)) * point.scaleX;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(point.x, point.y);
      state.drawing = true;
    }
    event.preventDefault();
  });

  overlay.addEventListener('pointermove', (event) => {
    if (!start) return;
    const point = pointerPoint(event);
    if (state.tool === 'draw') {
      ctx.lineTo(point.x, point.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(point.x, point.y);
      return;
    }
    const left = Math.min(start.displayX, point.displayX);
    const top = Math.min(start.displayY, point.displayY);
    cropBox = {
      x: left,
      y: top,
      w: Math.abs(point.displayX - start.displayX),
      h: Math.abs(point.displayY - start.displayY),
    };
    if (!cropBox.w || !cropBox.h) return;
    if (!cropBox.element) {
      cropBox.element = document.createElement('div');
      cropBox.element.className = 'img-crop';
      wrap.append(cropBox.element);
    }
    cropBox.element.style.left = `${cropBox.x}px`;
    cropBox.element.style.top = `${cropBox.y}px`;
    cropBox.element.style.width = `${cropBox.w}px`;
    cropBox.element.style.height = `${cropBox.h}px`;
  });

  const finish = () => {
    if (state.tool === 'draw' && state.drawing) {
      ctx.restore();
      state.drawing = false;
      snapshot();
      setStatus('Stroke added');
    } else if (state.tool === 'crop' && cropBox?.w > 4 && cropBox?.h > 4) {
      state.crop = cropBox;
      byId('applyCrop').disabled = false;
    }
    start = null;
  };
  overlay.addEventListener('pointerup', finish);
  overlay.addEventListener('pointercancel', finish);
}

function renderCanvas() {
  const wrap = document.createElement('div');
  wrap.className = 'img-wrap';
  wrap.append(canvas);
  stage.replaceChildren(wrap);
  wireOverlay(wrap);
  refreshPreview();
}

function applyCrop() {
  if (!state.crop) return;
  const { x, y, w, h } = state.crop;
  const scaleX = canvas.width / canvas.getBoundingClientRect().width;
  const scaleY = canvas.height / canvas.getBoundingClientRect().height;
  const sx = Math.max(0, Math.round(x * scaleX));
  const sy = Math.max(0, Math.round(y * scaleY));
  const sw = Math.min(canvas.width - sx, Math.max(1, Math.round(w * scaleX)));
  const sh = Math.min(canvas.height - sy, Math.max(1, Math.round(h * scaleY)));
  snapshot();
  replaceCanvas(sw, sh, (target) => target.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh));
  clearCrop();
  setStatus(`Cropped to ${sw} × ${sh}`);
}

function bakeAdjustments() {
  const filter = filterString();
  if (filter === 'none') return;
  snapshot();
  const width = canvas.width;
  const height = canvas.height;
  replaceCanvas(width, height, (target) => {
    target.filter = filter;
    target.drawImage(canvas, 0, 0);
  });
  for (const key of Object.keys(NEUTRAL)) byId(key).value = String(NEUTRAL[key]);
  state.preset = '';
  for (const button of document.querySelectorAll('[data-preset]')) button.classList.remove('is-active');
  refreshPreview();
  setStatus('Adjustments applied');
}

function resetAdjustments() {
  for (const key of Object.keys(NEUTRAL)) byId(key).value = String(NEUTRAL[key]);
  state.preset = '';
  for (const button of document.querySelectorAll('[data-preset]')) button.classList.remove('is-active');
  refreshPreview();
}

function rotate(direction) {
  snapshot();
  replaceCanvas(canvas.height, canvas.width, (target) => {
    target.translate(canvas.width / 2, canvas.height / 2);
    target.rotate((Math.PI / 2) * direction);
    target.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  });
  setStatus('Rotated');
}

function flip(horizontal) {
  snapshot();
  const width = canvas.width;
  const height = canvas.height;
  replaceCanvas(width, height, (target) => {
    if (horizontal) {
      target.translate(width, 0);
      target.scale(-1, 1);
    } else {
      target.translate(0, height);
      target.scale(1, -1);
    }
    target.drawImage(canvas, 0, 0);
  });
  setStatus(horizontal ? 'Flipped horizontally' : 'Flipped vertically');
}

function resize() {
  const width = Math.round(Number(byId('resizeW').value));
  const height = Math.round(Number(byId('resizeH').value));
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1 || width > 8192 || height > 8192) {
    setStatus('Enter a width and height between 1 and 8192.');
    return;
  }
  snapshot();
  replaceCanvas(width, height, (target) => target.drawImage(canvas, 0, 0, width, height));
  setStatus(`Resized to ${width} × ${height}`);
}

function save(format) {
  const filter = filterString();
  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = canvas.width;
  exportCanvas.height = canvas.height;
  const target = exportCanvas.getContext('2d');
  if (format === 'jpeg') {
    target.fillStyle = '#ffffff';
    target.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
  }
  target.filter = filter;
  target.drawImage(canvas, 0, 0);
  exportCanvas.toBlob((blob) => {
    if (!blob) {
      setStatus('Could not export this image.');
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${state.name}-edited.${format === 'jpeg' ? 'jpg' : 'png'}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(`Saved ${format === 'jpeg' ? 'JPEG' : 'PNG'}`);
  }, format === 'jpeg' ? 'image/jpeg' : 'image/png', 0.92);
}

function wireControls() {
  byId('undo').addEventListener('click', () => restore(state.index - 1));
  byId('redo').addEventListener('click', () => restore(state.index + 1));
  byId('rotateLeft').addEventListener('click', () => rotate(-1));
  byId('rotateRight').addEventListener('click', () => rotate(1));
  byId('flipH').addEventListener('click', () => flip(true));
  byId('flipV').addEventListener('click', () => flip(false));
  byId('applyCrop').addEventListener('click', applyCrop);
  byId('applyAdjust').addEventListener('click', bakeAdjustments);
  byId('resetAdjust').addEventListener('click', resetAdjustments);
  byId('resize').addEventListener('click', resize);
  byId('savePng').addEventListener('click', () => save('png'));
  byId('saveJpeg').addEventListener('click', () => save('jpeg'));

  for (const key of Object.keys(NEUTRAL)) byId(key).addEventListener('input', refreshPreview);
  for (const button of document.querySelectorAll('[data-tool]')) {
    button.addEventListener('click', () => setTool(button.dataset.tool));
  }
  for (const button of document.querySelectorAll('[data-preset]')) {
    button.addEventListener('click', () => {
      const value = button.dataset.preset;
      const active = state.preset !== value;
      state.preset = active ? value : '';
      for (const candidate of document.querySelectorAll('[data-preset]')) candidate.classList.remove('is-active');
      if (active) button.classList.add('is-active');
      refreshPreview();
    });
  }

  document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key === 'z') {
      event.preventDefault();
      restore(state.index + (event.shiftKey ? 1 : -1));
    } else if (key === 's') {
      event.preventDefault();
      save('png');
    }
  });
}

async function boot() {
  wireControls();
  const id = new URLSearchParams(location.search).get('id');
  if (!id || !/^[\w-]{1,64}$/.test(id)) {
    const error = document.createElement('div');
    error.className = 'img-error';
    error.textContent = 'Use File → Open Image in Gupta to choose a picture.';
    stage.replaceChildren(error);
    return;
  }
  try {
    setStatus('Opening image…');
    const response = await fetch(new URL(`./file/${encodeURIComponent(id)}`, location.href));
    if (!response.ok) throw new Error('The image is no longer available.');
    const blob = await response.blob();
    const bitmap = await createImageBitmap(blob);
    state.name = (new URLSearchParams(location.search).get('name') || 'image').slice(0, 120);
    byId('fileName').textContent = state.name;
    showImage(bitmap);
    renderCanvas();
    updateHistoryButtons();
  } catch (error) {
    const errorBox = document.createElement('div');
    errorBox.className = 'img-error';
    errorBox.textContent = `Could not open this image: ${error.message}`;
    stage.replaceChildren(errorBox);
    setStatus('');
  }
}

void boot();
