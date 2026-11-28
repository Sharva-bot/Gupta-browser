(async () => {
  const { t } = blancI18n;
  const form = document.getElementById('addForm');
  const textInput = document.getElementById('text');
  const whenInput = document.getElementById('when');
  const list = document.getElementById('list');
  const empty = document.getElementById('empty');
  const summaryEl = document.getElementById('todoSummary');
  const clearDone = document.getElementById('clearDone');
  const filterButtons = [...document.querySelectorAll('.todo-filters button')];
  const api = window.bowserPages.todos;

  const dateTimeFormat = new Intl.DateTimeFormat(blancI18n.formatLocale(), {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  function dueLabel(todo) {
    if (todo.done) return t('reminders.finished', { when: dateTimeFormat.format(new Date(todo.dueAt)) });
    if (!todo.dueAt) return t('todos.noDeadline');
    const when = dateTimeFormat.format(new Date(todo.dueAt));
    return todo.dueAt <= Date.now() ? t('reminders.overdue', { when }) : t('reminders.due', { when });
  }

  let filter = 'all';
  let refreshGeneration = 0;
  let lastSignature = null;

  function matches(todo) {
    if (filter === 'pending') return !todo.done;
    if (filter === 'finished') return todo.done;
    return true;
  }

  async function refresh() {
    const generation = ++refreshGeneration;
    const [items, counts] = await Promise.all([api.list(), api.summary()]);
    if (generation !== refreshGeneration) return;
    const signature = `${filter}:${JSON.stringify(items)}:${JSON.stringify(counts)}`;
    if (signature === lastSignature) return;
    lastSignature = signature;
    summaryEl.textContent = t('todos.summary', counts);
    const focusedAction = list.contains(document.activeElement)
      ? document.activeElement.dataset.actionKey : null;
    list.replaceChildren();
    const visible = items.filter(matches);
    empty.hidden = visible.length > 0;
    for (const todo of visible) {
      const row = document.createElement('li');
      row.className = 'todo-row';
      row.dataset.done = String(todo.done);

      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = todo.done;
      check.setAttribute('aria-label', t('reminders.markDone'));
      check.dataset.actionKey = `${todo.id}:toggle`;
      check.addEventListener('change', async () => {
        await api.toggle(todo.id);
        refresh();
      });

      const main = document.createElement('div');
      main.className = 'todo-main-text';
      const text = document.createElement('span');
      text.className = 'todo-text';
      text.dataset.i18nIgnore = '';
      text.textContent = todo.text;
      const meta = document.createElement('span');
      meta.className = 'todo-meta';
      meta.dataset.overdue = String(!todo.done && !!todo.dueAt && todo.dueAt <= Date.now());
      meta.textContent = dueLabel(todo);
      main.append(text, meta);

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'todo-delete';
      remove.textContent = t('reminders.delete');
      remove.dataset.actionKey = `${todo.id}:delete`;
      remove.addEventListener('click', async () => {
        await api.remove(todo.id);
        refresh();
      });

      row.append(check, main, remove);
      list.append(row);
    }
    if (focusedAction) {
      [...list.querySelectorAll('[data-action-key]')]
        .find((node) => node.dataset.actionKey === focusedAction)?.focus({ preventScroll: true });
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = textInput.value.trim();
    if (!text) return;
    const dueAt = whenInput.value ? new Date(whenInput.value).getTime() : undefined;
    await api.add({ text, dueAt });
    textInput.value = '';
    whenInput.value = '';
    textInput.focus();
    refresh();
  });

  clearDone.addEventListener('click', async () => {
    await api.clearDone();
    refresh();
  });

  for (const button of filterButtons) {
    button.addEventListener('click', () => {
      filter = button.dataset.filter;
      for (const candidate of filterButtons) candidate.classList.toggle('is-active', candidate === button);
      refresh();
    });
  }

  setInterval(() => {
    if (!document.hidden) refresh();
  }, 1000);
  refresh();
})();
