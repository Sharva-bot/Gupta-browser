// Host glue for the floating vertical rail view. Main owns tab state and the
// page-preview frames; this document only renders what main hands it.
(() => {
  'use strict';
  const api = window.browserAPI;
  const preview = document.getElementById('railPreview');
  if (!api) return;

  api.onTabsUpdated((payload) => {
    window.blancChromeAppearance?.apply(payload);
    const active = (payload?.tabs || []).find((tab) => tab.id === payload.activeTabId);
    if (active?.private) document.documentElement.dataset.theme = 'private';
    else delete document.documentElement.dataset.theme;
    window.blancVerticalTabs?.render(payload);
  });

  api.onRailPreview((dataUrl) => {
    if (!preview) return;
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      preview.style.backgroundImage = '';
      delete document.documentElement.dataset.railPreview;
      return;
    }
    preview.style.backgroundImage = `url("${dataUrl.replace(/["\\]/g, '\\$&')}")`;
    document.documentElement.dataset.railPreview = 'true';
  });
})();
