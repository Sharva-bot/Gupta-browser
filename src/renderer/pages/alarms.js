(async () => {
  const { t } = blancI18n;
  const api = window.bowserPages.alarms;
  const form = document.getElementById('addForm');
  const timeInput = document.getElementById('time');
  const labelInput = document.getElementById('label');
  const repeatInput = document.getElementById('repeat');
  const list = document.getElementById('list');
  const empty = document.getElementById('empty');

  let generation = 0;
  let signature = null;

  async function refresh() {
    const current = ++generation;
    const alarms = await api.list();
    if (current !== generation) return;
    const next = JSON.stringify(alarms);
    if (next === signature) return;
    signature = next;
    list.replaceChildren();
    empty.hidden = alarms.length > 0;
    for (const alarm of alarms) {
      const row = document.createElement('li');
      row.className = 'todo-row';
      row.dataset.done = String(!alarm.enabled);

      const enabled = document.createElement('input');
      enabled.type = 'checkbox';
      enabled.checked = alarm.enabled;
      enabled.setAttribute('aria-label', t('alarms.enabled'));
      enabled.addEventListener('change', async () => {
        await api.toggle(alarm.id);
        refresh();
      });

      const main = document.createElement('div');
      main.className = 'todo-main-text';
      const text = document.createElement('span');
      text.className = 'todo-text';
      text.dataset.i18nIgnore = '';
      text.textContent = alarm.label || alarm.time;
      const meta = document.createElement('span');
      meta.className = 'todo-meta';
      meta.textContent = alarm.repeatDaily ? `${alarm.time} · ${t('alarms.repeat')}` : alarm.time;
      main.append(text, meta);

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'todo-delete';
      remove.textContent = t('reminders.delete');
      remove.addEventListener('click', async () => {
        await api.remove(alarm.id);
        refresh();
      });

      row.append(enabled, main, remove);
      list.append(row);
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!timeInput.value) return;
    await api.add({ time: timeInput.value, label: labelInput.value, repeatDaily: repeatInput.checked });
    labelInput.value = '';
    repeatInput.checked = false;
    labelInput.focus();
    refresh();
  });

  setInterval(() => {
    if (!document.hidden) refresh();
  }, 1000);
  refresh();
})();
