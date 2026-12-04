import { evaluate, convert, formatNumber, UNIT_CATEGORIES } from './calculator-engine.mjs';

const locale = (() => {
  try {
    return window.blancI18n?.formatLocale?.() ?? 'en';
  } catch {
    return 'en';
  }
})();

const KEYS = {
  history: 'gupta.calculator.history',
  angle: 'gupta.calculator.angle',
  view: 'gupta.calculator.view',
  sci: 'gupta.calculator.scientific',
  sciUrl: 'gupta.calculator.scientificUrl',
  converter: 'gupta.calculator.converter',
};

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private tabs and locked-down profiles simply forget */
  }
}

// ---------- Calculator ----------

const calcView = document.getElementById('calcView');
const converterView = document.getElementById('converterView');
const viewTabs = [...document.querySelectorAll('.calc-tabs [data-view]')];
const displayEl = document.getElementById('calcDisplay');
const previewEl = document.getElementById('calcPreview');
const angleBadge = document.getElementById('angleBadge');
const angleToggle = document.getElementById('angleToggle');
const sciToggle = document.getElementById('sciToggle');
const sciPad = document.getElementById('sciPad');
const sciUrlInput = document.getElementById('sciUrl');
const sciUrlSave = document.getElementById('sciUrlSave');
const historyList = document.getElementById('historyList');
const historyEmpty = document.getElementById('historyEmpty');
const clearHistory = document.getElementById('clearHistory');

const state = {
  expression: '',
  lastExpression: '',
  lastValue: null,
  justEvaluated: false,
  angleMode: readStorage(KEYS.angle) === 'rad' ? 'rad' : 'deg',
  sci: readStorage(KEYS.sci) !== '0',
  view: readStorage(KEYS.view) === 'converter' ? 'converter' : 'calculator',
  history: loadHistory(),
};

function loadHistory() {
  try {
    const raw = JSON.parse(readStorage(KEYS.history) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((entry) => entry && typeof entry.expression === 'string' && Number.isFinite(entry.value))
      .slice(0, 40);
  } catch {
    return [];
  }
}

function saveHistory() {
  writeStorage(KEYS.history, JSON.stringify(state.history.slice(0, 40)));
}

function pretty(expression) {
  return expression
    .replace(/asin/g, 'sin⁻¹')
    .replace(/acos/g, 'cos⁻¹')
    .replace(/atan/g, 'tan⁻¹')
    .replace(/log2/g, 'log₂')
    .replace(/log/g, 'log₁₀')
    .replace(/sqrt/g, '√')
    .replace(/tau/g, 'τ')
    .replace(/pi/g, 'π')
    .replace(/\*/g, '×')
    .replace(/\//g, '÷')
    .replace(/-/g, '−');
}

const VALUE_START = /^(?:[0-9.]|sin|cos|tan|asin|acos|atan|sinh|cosh|tanh|log|ln|sqrt|abs|exp|floor|ceil|round|pi|tau|e|\()/;

function insert(token) {
  if (state.justEvaluated) {
    state.expression = VALUE_START.test(token) ? '' : state.expression;
    state.justEvaluated = false;
  }
  state.expression += token;
  render();
}

function backspace() {
  if (state.justEvaluated) {
    state.expression = '';
    state.justEvaluated = false;
    render();
    return;
  }
  const trimmed = state.expression.replace(
    /(?:asin|acos|atan|sinh|cosh|tanh|sqrt|floor|ceil|round|log2|sin|cos|tan|log|ln|abs|exp|pi|tau)\(?$/,
    '',
  );
  state.expression = trimmed === state.expression ? state.expression.slice(0, -1) : trimmed;
  render();
}

function clearAll() {
  state.expression = '';
  state.lastExpression = '';
  state.lastValue = null;
  state.justEvaluated = false;
  render();
}

function toggleSign() {
  const match = /(-?)(\d*\.?\d+)$/.exec(state.expression);
  if (match) {
    const start = state.expression.length - match[0].length;
    const replacement = match[1] ? match[2] : `-${match[2]}`;
    state.expression = state.expression.slice(0, start) + replacement;
  } else {
    state.expression = state.expression ? `-(${state.expression})` : '-';
  }
  state.justEvaluated = false;
  render();
}

function addHistory(expression, value) {
  state.history.unshift({ expression, value });
  if (state.history.length > 40) state.history.length = 40;
  saveHistory();
}

function equals() {
  if (!state.expression.trim()) return;
  let value;
  try {
    value = evaluate(state.expression, { angleMode: state.angleMode });
  } catch {
    previewEl.textContent = 'Cannot evaluate that expression';
    return;
  }
  if (!Number.isFinite(value)) {
    previewEl.textContent = 'Cannot evaluate that expression';
    return;
  }
  state.lastExpression = state.expression;
  state.lastValue = value;
  addHistory(state.expression, value);
  state.expression = Object.is(value, -0) ? '0' : String(value);
  state.justEvaluated = true;
  render();
}

function previewValue() {
  const expression = state.expression.trim();
  if (!expression) return null;
  if (/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(expression)) return null;
  try {
    const value = evaluate(expression, { angleMode: state.angleMode });
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function renderHistory() {
  const items = state.history.map((entry) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.title = `${entry.expression} = ${formatNumber(entry.value, locale)}`;
    const expression = document.createElement('span');
    expression.className = 'h-expression';
    expression.textContent = pretty(entry.expression);
    const value = document.createElement('span');
    value.className = 'h-value';
    value.textContent = formatNumber(entry.value, locale);
    button.append(expression, value);
    button.addEventListener('click', () => {
      state.expression = entry.expression;
      state.justEvaluated = false;
      render();
    });
    li.append(button);
    return li;
  });
  historyList.replaceChildren(...items);
  historyEmpty.hidden = state.history.length > 0;
}

function render() {
  if (state.justEvaluated && state.lastValue !== null) {
    displayEl.textContent = formatNumber(state.lastValue, locale);
    previewEl.textContent = state.lastExpression ? `${pretty(state.lastExpression)} =` : '';
  } else {
    displayEl.textContent = state.expression ? pretty(state.expression) : '0';
    const preview = previewValue();
    previewEl.textContent = preview === null ? '' : `= ${formatNumber(preview, locale)}`;
  }
  angleBadge.textContent = state.angleMode.toUpperCase();
  angleToggle.textContent = state.angleMode.toUpperCase();
  renderHistory();
}

function setAngle(mode) {
  state.angleMode = mode === 'rad' ? 'rad' : 'deg';
  writeStorage(KEYS.angle, state.angleMode);
  render();
}

function validScientificUrl(value) {
  try {
    const parsed = new URL(String(value || '').trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : '';
  } catch {
    return '';
  }
}

function setScientific(on) {
  state.sci = on;
  sciPad.hidden = !on;
  sciToggle.setAttribute('aria-pressed', String(on));
  writeStorage(KEYS.sci, on ? '1' : '0');
}

function setView(view) {
  state.view = view === 'converter' ? 'converter' : 'calculator';
  calcView.hidden = state.view !== 'calculator';
  converterView.hidden = state.view !== 'converter';
  for (const tab of viewTabs) {
    tab.setAttribute('aria-selected', String(tab.dataset.view === state.view));
  }
  writeStorage(KEYS.view, state.view);
}

// ---------- Unit converter ----------

const convCategories = document.getElementById('convCategories');
const convValue = document.getElementById('convValue');
const convFrom = document.getElementById('convFrom');
const convTo = document.getElementById('convTo');
const convResult = document.getElementById('convResult');
const convSwap = document.getElementById('convSwap');
const convCatName = document.getElementById('convCatName');
const convAll = document.getElementById('convAll');

const categoryById = (id) => UNIT_CATEGORIES.find((entry) => entry.id === id) ?? UNIT_CATEGORIES[0];

const conv = loadConverter();

function loadConverter() {
  const fallback = { categoryId: 'length', from: 'm', to: 'cm', value: '1' };
  try {
    const raw = JSON.parse(readStorage(KEYS.converter) || 'null');
    if (!raw || typeof raw !== 'object') return fallback;
    const category = categoryById(raw.categoryId);
    const has = (id) => category.units.some((unit) => unit.id === id);
    return {
      categoryId: category.id,
      from: has(raw.from) ? raw.from : category.defaultFrom,
      to: has(raw.to) ? raw.to : category.defaultTo,
      value: typeof raw.value === 'string' ? raw.value : '1',
    };
  } catch {
    return fallback;
  }
}

function persistConverter() {
  writeStorage(KEYS.converter, JSON.stringify(conv));
}

function renderCategories() {
  const chips = UNIT_CATEGORIES.map((category) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'conv-chip';
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', String(category.id === conv.categoryId));
    button.dataset.category = category.id;
    button.textContent = category.name;
    return button;
  });
  convCategories.replaceChildren(...chips);
}

function renderUnits() {
  const category = categoryById(conv.categoryId);
  const options = (selected) => category.units.map((unit) => {
    const option = document.createElement('option');
    option.value = unit.id;
    option.textContent = `${unit.symbol} — ${unit.name}`;
    option.selected = unit.id === selected;
    return option;
  });
  convFrom.replaceChildren(...options(conv.from));
  convTo.replaceChildren(...options(conv.to));
  convFrom.value = conv.from;
  convTo.value = conv.to;
  convCatName.textContent = category.name;
}

function parseValue(text) {
  const cleaned = String(text).replace(/[\s,]/g, '');
  if (!cleaned) return NaN;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : NaN;
}

function updateConversion() {
  const category = categoryById(conv.categoryId);
  const value = parseValue(convValue.value);
  if (!Number.isFinite(value)) {
    convResult.textContent = '—';
    convAll.replaceChildren();
    return;
  }
  let result = NaN;
  try {
    result = convert(value, category.id, conv.from, conv.to);
  } catch {
    result = NaN;
  }
  convResult.textContent = Number.isFinite(result) ? formatNumber(result, locale, 10) : '—';

  const rows = category.units.map((unit) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.className = 'unit-name';
    name.textContent = `${unit.name} (${unit.symbol})`;
    const converted = document.createElement('span');
    converted.className = 'unit-value';
    try {
      const convertedValue = convert(value, category.id, conv.from, unit.id);
      converted.textContent = Number.isFinite(convertedValue) ? formatNumber(convertedValue, locale, 8) : '—';
    } catch {
      converted.textContent = '—';
    }
    li.append(name, converted);
    return li;
  });
  convAll.replaceChildren(...rows);
}

function setCategory(id) {
  const category = categoryById(id);
  conv.categoryId = category.id;
  conv.from = category.defaultFrom;
  conv.to = category.defaultTo;
  renderCategories();
  renderUnits();
  updateConversion();
  persistConverter();
}

// ---------- Wiring ----------

document.addEventListener('click', (event) => {
  const key = event.target.closest('.calc-key');
  if (key) {
    if (key.dataset.insert !== undefined) insert(key.dataset.insert);
    else if (key.dataset.action === 'clear') clearAll();
    else if (key.dataset.action === 'backspace') backspace();
    else if (key.dataset.action === 'sign') toggleSign();
    else if (key.dataset.action === 'equals') equals();
    return;
  }
  const chip = event.target.closest('.conv-chip');
  if (chip) setCategory(chip.dataset.category);
});

document.addEventListener('keydown', (event) => {
  if (state.view !== 'calculator') return;
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const tag = event.target?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  const key = event.key;
  if (/^[0-9]$/.test(key) || ['+', '-', '*', '/', '^', '%', '(', ')', '.'].includes(key)) {
    event.preventDefault();
    insert(key);
  } else if (key === 'x' || key === 'X') {
    event.preventDefault();
    insert('*');
  } else if (key === 'Enter' || key === '=') {
    event.preventDefault();
    equals();
  } else if (key === 'Backspace') {
    event.preventDefault();
    backspace();
  } else if (key === 'Escape' || key === 'Delete') {
    event.preventDefault();
    clearAll();
  }
});

for (const tab of viewTabs) {
  tab.addEventListener('click', () => setView(tab.dataset.view));
}

sciToggle.addEventListener('click', () => {
  const url = validScientificUrl(sciUrlInput?.value);
  if (url) {
    window.bowserPages?.calculator?.openScientificUrl?.(url);
    return;
  }
  setScientific(!state.sci);
});
sciUrlSave?.addEventListener('click', () => {
  const url = validScientificUrl(sciUrlInput?.value);
  if (!url) {
    sciUrlInput.title = 'Enter an http(s) URL, or leave empty to toggle the scientific keypad.';
    return;
  }
  writeStorage(KEYS.sciUrl, url);
  sciUrlInput.value = url;
  sciUrlInput.title = 'Scientific URL saved';
});
angleToggle.addEventListener('click', () => setAngle(state.angleMode === 'deg' ? 'rad' : 'deg'));
clearHistory.addEventListener('click', () => {
  state.history = [];
  saveHistory();
  renderHistory();
});

convValue.addEventListener('input', () => {
  conv.value = convValue.value;
  updateConversion();
  persistConverter();
});
convFrom.addEventListener('change', () => {
  conv.from = convFrom.value;
  updateConversion();
  persistConverter();
});
convTo.addEventListener('change', () => {
  conv.to = convTo.value;
  updateConversion();
  persistConverter();
});
convSwap.addEventListener('click', () => {
  [conv.from, conv.to] = [conv.to, conv.from];
  renderUnits();
  updateConversion();
  persistConverter();
});

// ---------- Boot ----------

convValue.value = conv.value;
if (sciUrlInput) sciUrlInput.value = readStorage(KEYS.sciUrl) || '';
setView(state.view);
setScientific(state.sci);
setAngle(state.angleMode);
renderCategories();
renderUnits();
updateConversion();
render();
