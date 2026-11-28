(async () => {
  const { t } = blancI18n;
  const form = document.getElementById('addForm');
  const textInput = document.getElementById('text');
  const whenInput = document.getElementById('when');
  const clearDone = document.getElementById('clearDone');
  const list = document.getElementById('list');
  const api = window.bowserPages.reminders;

  const dateTimeFormat = new Intl.DateTimeFormat(blancI18n.formatLocale(), {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  // datetime-local wants a local "YYYY-MM-DDTHH:MM" value, not an ISO string.
  function localInputValue(ms) {
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
      + `T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  const defaultWhen = () => Date.now() + 60 * 60 * 1000;
  function resetWhen() {
    whenInput.value = localInputValue(defaultWhen());
  }

  function dueLabel(reminder) {
    const when = dateTimeFormat.format(new Date(reminder.dueAt));
    if (reminder.done) return t('reminders.finished', { when });
    if (reminder.dueAt <= Date.now()) return t('reminders.overdue', { when });
    return t('reminders.due', { when });
  }

  let refreshGeneration = 0;
  let lastSignature = null;

  async function refresh() {
    const generation = ++refreshGeneration;
    const items = await api.list();
    if (generation !== refreshGeneration) return;
    const signature = JSON.stringify(items);
    if (signature === lastSignature) return;
    lastSignature = signature;
    const focusedAction = list.contains(document.activeElement)
      ? document.activeElement.dataset.actionKey : null;
    list.replaceChildren();

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.setAttribute('role', 'status');
      empty.textContent = t('reminders.empty');
      list.append(empty);
      return;
    }

    for (const reminder of items) {
      const row = document.createElement('div');
      row.className = 'row';
      row.dataset.done = String(reminder.done);

      const main = document.createElement('div');
      main.className = 'main';
      main.dataset.i18nIgnore = ''; // the reminder text is user-authored
      const title = document.createElement('div');
      title.className = 'title';
      title.textContent = reminder.text;
      main.append(title);

      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = dueLabel(reminder);
      meta.dataset.done = String(reminder.done);

      const actions = document.createElement('div');
      actions.className = 'actions';
      if (!reminder.done) {
        const done = document.createElement('button');
        done.textContent = t('reminders.markDone');
        done.dataset.actionKey = `${reminder.id}:done`;
        done.addEventListener('click', async () => {
          await api.markDone(reminder.id);
          refresh();
        });
        actions.append(done);
      }
      const remove = document.createElement('button');
      remove.textContent = t('reminders.delete');
      remove.dataset.actionKey = `${reminder.id}:delete`;
      remove.className = 'danger';
      remove.addEventListener('click', async () => {
        await api.remove(reminder.id);
        refresh();
      });
      actions.append(remove);

      row.append(main, meta, actions);
      list.append(row);
    }

    if (focusedAction) {
      const replacement = [...list.querySelectorAll('[data-action-key]')]
        .find((button) => button.dataset.actionKey === focusedAction);
      (replacement ?? textInput).focus({ preventScroll: true });
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = textInput.value.trim();
    const dueAt = new Date(whenInput.value).getTime();
    if (!text || !Number.isFinite(dueAt)) return;
    await api.add({ text, dueAt });
    textInput.value = '';
    resetWhen();
    textInput.focus();
    refresh();
  });

  clearDone.addEventListener('click', async () => {
    await api.clearDone();
    refresh();
  });

  resetWhen();
  // Overdue labels and freshly-fired reminders arrive without a push event,
  // so poll while visible (same cadence as the Downloads page).
  setInterval(() => {
    if (!document.hidden) refresh();
  }, 1000);
  refresh();
})();
