'use strict';
// Paints the chrome strip's header background. Kept in its own document script
// so it runs the moment the CSS variables it reads are ready, before the tab
// payload's first paint. The strip only owns the paint; the choice itself and
// the uploaded image live in main.
(() => {
  const HEX = { white: '#efe6d8', black: '#100d0b' };

  function apply(payload = {}) {
    const root = document.documentElement;
    const choice = payload.headerBackground;
    const version = Number(payload.headerBackgroundVersion) || 0;
    if (choice === 'white' || choice === 'black' || (choice === 'custom' && version > 0)) {
      root.dataset.headerBg = choice;
    } else {
      delete root.dataset.headerBg;
    }
    root.style.setProperty(
      '--header-bg-image',
      choice === 'custom' && version > 0
        ? `url("gupta-chrome://index/header-background/${version}")`
        : 'none',
    );
    if (choice === 'white' || choice === 'black') {
      root.style.setProperty('--page-bg', HEX[choice]);
    } else if (choice === 'custom') {
      root.style.setProperty('--page-bg', HEX.black);
    } else {
      root.style.removeProperty('--page-bg');
    }
  }

  window.guptaHeaderBackground = { apply };

  const boot = window.__guptaBoot;
  if (boot && boot.tabs && boot.tabs.get_all) {
    Promise.resolve(boot.tabs.get_all())
      .then((payload) => {
        if (payload) apply(payload);
      })
      .catch(() => {});
  }
})();
