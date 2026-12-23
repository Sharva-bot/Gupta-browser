// The floating permission-prompt surface: a small always-on-top
// WebContentsView main attaches bottom-center over the page while prompts
// are pending (it must be its own view — the strip document only paints the
// top band; everything below chromeHeight is covered by the tab's view).
// One visible prompt at a time, FIFO, exactly the queue the strip used to
// run. Main attaches/detaches the view on queue transitions; this document
// only renders and answers.
(() => {
  const permissionBar = document.getElementById('permissionBar');
  const permissionText = document.getElementById('permissionText');
  const permissionGlyphs = document.getElementById('permissionGlyphs');
  const permissionSite = document.getElementById('permissionSite');
  const permAllowBtn = document.getElementById('permAllowBtn');
  const permBlockBtn = document.getElementById('permBlockBtn');

  // One glyph per capability family. Unknown requests get the shield, so a
  // permission Chromium adds later still reads as a deliberate choice.
  const GLYPHS = ['permGlyphMic', 'permGlyphCam', 'permGlyphSpeaker',
    'permGlyphLocation', 'permGlyphApp', 'permGlyphGeneric'];

  function showGlyphs(ids) {
    for (const id of GLYPHS) {
      document.getElementById(id)?.toggleAttribute('hidden', !ids.includes(id));
    }
  }

  const permissionQueue = [];
  let activePermissionPrompt = null;

  // A long host is shortened from the START so its registrable domain stays
  // visible: cutting the end could turn accounts.google.com.evil.example into
  // a reassuring "accounts.google.com.ev…". The full host is the tooltip.
  // Capping the host also keeps the whole request within the bar's two lines.
  function elideHost(host) {
    const max = 32;
    return host.length <= max ? host : `…${host.slice(host.length - (max - 1))}`;
  }

  // One complete message per request (F44: no sentence assembly); tag 0 is
  // the host.
  function promptParts({ permission, mediaTypes }, host) {
    if (permission === 'media') {
      const wantsAudio = mediaTypes.includes('audio');
      const wantsVideo = mediaTypes.includes('video');
      if (wantsAudio && wantsVideo) return guptaI18n.parts('permission.prompt.cameraMicrophone', { host });
      if (wantsVideo) return guptaI18n.parts('permission.prompt.camera', { host });
      return guptaI18n.parts('permission.prompt.microphone', { host });
    }
    if (permission === 'geolocation') return guptaI18n.parts('permission.prompt.geolocation', { host });
    if (permission === 'notifications') return guptaI18n.parts('permission.prompt.notifications', { host });
    if (permission === 'speaker-selection' || permission === 'audio') {
      return guptaI18n.parts('permission.prompt.speaker', { host });
    }
    if (permission === 'openExternal') return guptaI18n.parts('permission.prompt.openExternal', { host });
    return guptaI18n.parts('permission.prompt.other', { host, permission });
  }

  function renderPrompt(prompt) {
    const host = new URL(prompt.origin).host;
    permissionText.replaceChildren(...promptParts(prompt, elideHost(host)).map((part) => {
      if (part.tag === undefined) return document.createTextNode(part.text);
      const hostEl = document.createElement('span');
      hostEl.className = 'permission-host';
      hostEl.textContent = part.text;
      hostEl.title = host;
      hostEl.dataset.i18nIgnore = 'title'; // the full host is page data
      return hostEl;
    }));
  }

  function showNextPermissionPrompt() {
    activePermissionPrompt = permissionQueue.shift() ?? null;
    permissionBar.hidden = !activePermissionPrompt;
    if (activePermissionPrompt) {
      const prompt = activePermissionPrompt;
      renderPrompt(prompt);
      if (permissionSite) permissionSite.textContent = new URL(prompt.origin).host;
      const media = prompt.permission === 'media' ? prompt.mediaTypes : [];
      const glyphs = [];
      if (media.includes('audio')) glyphs.push('permGlyphMic');
      if (media.includes('video')) glyphs.push('permGlyphCam');
      if (prompt.permission === 'speaker-selection' || prompt.permission === 'audio') glyphs.push('permGlyphSpeaker');
      if (prompt.permission === 'geolocation') glyphs.push('permGlyphLocation');
      if (prompt.permission === 'openExternal') glyphs.push('permGlyphApp');
      if (!glyphs.length) glyphs.push('permGlyphGeneric');
      permissionGlyphs.hidden = false;
      // toggleAttribute — SVGElement has no hidden IDL property.
      showGlyphs(glyphs);
    }
  }

  function answerPermissionPrompt(allow) {
    if (!activePermissionPrompt) return;
    window.browserAPI.respondPermission(activePermissionPrompt.id, allow);
    showNextPermissionPrompt();
  }

  permAllowBtn.addEventListener('click', () => answerPermissionPrompt(true));
  permBlockBtn.addEventListener('click', () => answerPermissionPrompt(false));

  window.browserAPI.onPermissionPrompt((payload) => {
    // Main replays pending prompts on this document's first load; a replayed
    // id may already be queued or showing — never show one prompt twice.
    if (activePermissionPrompt?.id === payload.id) return;
    if (permissionQueue.some((entry) => entry.id === payload.id)) return;
    permissionQueue.push(payload);
    if (!activePermissionPrompt) showNextPermissionPrompt();
  });
})();
