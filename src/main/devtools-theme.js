const { app } = require('electron');

/**
 * Gupta skin for Chromium's DevTools frontend.
 *
 * Electron hands us the `devtools://` WebContents through
 * `web-contents-created`, so the whole inspector window can be rethemed from
 * the main process: no packed frontend edits, no DevTools extension. The
 * frontend derives nearly every color from CSS custom properties on `:root`
 * (and on its two theme classes), so overriding those tokens with
 * `!important` restyles panels, toolbars, grids, the console and the code
 * editor in one pass, then a handful of selectors tidy the frame.
 *
 * The palette is the same Sunrise palette the chrome and internal pages use
 * (tokens.json / pages.css): warm ivory + ink in light mode, deep brown +
 * cream in dark mode, with the gold accent reserved for selection and active
 * tabs. It follows the OS/app theme, so Inspect matches the rest of Gupta
 * instead of shipping a second, monochrome identity.
 *
 * Applied on every DevTools open, so "Inspect" and the standalone shortcut
 * agree.
 */

const DEVTOOLS_CSS = String.raw`
  :root,
  .theme-with-dark-background,
  .theme-with-light-background {
    --color-background: #17130f !important;
    --color-background-elevation-1: #221d17 !important;
    --color-background-elevation-2: #2d251d !important;
    --color-background-elevation-3: #3a3025 !important;
    --color-background-elevation-4: #4a3e31 !important;
    --color-background-opacity-50: rgba(34, 29, 23, 0.55) !important;
    --color-background-opacity-80: rgba(34, 29, 23, 0.88) !important;
    --color-darker-background: #120f0b !important;
    --color-text-primary: #f7f0e5 !important;
    --color-text-secondary: #b8aa98 !important;
    --color-text-disabled: #806f5b !important;
    --color-text-primary-opacity-50: rgba(247, 240, 229, 0.5) !important;
    --color-primary: #f7f0e5 !important;
    --color-primary-bright: #ffffff !important;
    --color-accent: #d4ad66 !important;
    --color-accent-bright: #e9c98d !important;
    --color-accent-dimmed: rgba(212, 173, 102, 0.16) !important;
    --color-border: #4a3e31 !important;
    --color-toolbar-background: #221d17 !important;
    --color-toolbar-text: #f7f0e5 !important;
    --color-toolbar-hover: rgba(247, 240, 229, 0.08) !important;
    --color-button-background: #2d251d !important;
    --color-button-hover: #3a3025 !important;
    --color-details-background: #221d17 !important;
    --color-details-background-hover: #2d251d !important;
    --color-split-view-vertical-border: #4a3e31 !important;
    --color-split-view-horizontal-border: #4a3e31 !important;
    --color-grid-header-background: #2d251d !important;
    --color-grid-row-hover: #3a3025 !important;
    --color-grid-row-selected: #4a3e31 !important;
    --color-selection-background: rgba(212, 173, 102, 0.22) !important;
    --color-link: #e9c98d !important;
    --color-focus-ring: #d4ad66 !important;
    --color-syntax-string: #b7cf9a !important;
    --color-syntax-number: #e9c98d !important;
    --color-syntax-keyword: #d7b6e6 !important;
    --color-syntax-comment: #968876 !important;
    --color-syntax-property: #9fc6dd !important;
    --color-syntax-variable: #f0d5b0 !important;
    --ui-font-family: "Inter", "Segoe UI Variable", "Segoe UI", system-ui, sans-serif !important;
    --monospace-font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace !important;
    --source-code-font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace !important;
    --source-code-font-size: 12px !important;
  }

  @media (prefers-color-scheme: light) {
    :root,
    .theme-with-light-background,
    .theme-with-dark-background {
      --color-background: #f7f0e5 !important;
      --color-background-elevation-1: #fffcf7 !important;
      --color-background-elevation-2: #efe6d8 !important;
      --color-background-elevation-3: #e6dac8 !important;
      --color-background-elevation-4: #ddd2c2 !important;
      --color-background-opacity-50: rgba(255, 252, 247, 0.55) !important;
      --color-background-opacity-80: rgba(255, 252, 247, 0.88) !important;
      --color-darker-background: #efe6d8 !important;
      --color-text-primary: #12100b !important;
      --color-text-secondary: #6b6257 !important;
      --color-text-disabled: #9c9081 !important;
      --color-text-primary-opacity-50: rgba(18, 16, 11, 0.5) !important;
      --color-primary: #12100b !important;
      --color-primary-bright: #000000 !important;
      --color-accent: #805d28 !important;
      --color-accent-bright: #98702f !important;
      --color-accent-dimmed: rgba(128, 93, 40, 0.14) !important;
      --color-border: #ddd2c2 !important;
      --color-toolbar-background: #efe6d8 !important;
      --color-toolbar-text: #12100b !important;
      --color-toolbar-hover: rgba(18, 16, 11, 0.06) !important;
      --color-button-background: #fffcf7 !important;
      --color-button-hover: #efe6d8 !important;
      --color-details-background: #fffcf7 !important;
      --color-details-background-hover: #f7f0e5 !important;
      --color-split-view-vertical-border: #ddd2c2 !important;
      --color-split-view-horizontal-border: #ddd2c2 !important;
      --color-grid-header-background: #f7f0e5 !important;
      --color-grid-row-hover: #efe6d8 !important;
      --color-grid-row-selected: #e6dac8 !important;
      --color-selection-background: rgba(128, 93, 40, 0.18) !important;
      --color-link: #805d28 !important;
      --color-focus-ring: #805d28 !important;
      --color-syntax-string: #4f6f36 !important;
      --color-syntax-number: #8a5a1e !important;
      --color-syntax-keyword: #7d3f8c !important;
      --color-syntax-comment: #8c8174 !important;
      --color-syntax-property: #2f5f80 !important;
      --color-syntax-variable: #8a5a1e !important;
    }
  }

  body,
  .root-view,
  .vbox,
  .widget,
  .main-tabbed-pane,
  .panel {
    background-color: var(--color-background) !important;
    color: var(--color-text-primary) !important;
  }

  .toolbar {
    border-bottom: 1px solid var(--color-border) !important;
    box-shadow: none !important;
  }

  .toolbar-button,
  .tabbed-pane-header-tab {
    border-radius: 8px !important;
  }

  .toolbar-button:hover {
    background-color: var(--color-toolbar-hover) !important;
  }

  .tabbed-pane-header {
    background-color: var(--color-toolbar-background) !important;
    border-bottom: 1px solid var(--color-border) !important;
  }

  .tabbed-pane-header-tab.selected {
    border-bottom-color: var(--color-accent) !important;
    color: var(--color-accent) !important;
  }

  .monospace,
  .code-editor,
  .cm-editor,
  .cm-content,
  .console-message-text,
  .source-code {
    font-family: var(--monospace-font-family) !important;
  }

  .console-message {
    border-bottom: 1px solid var(--color-border) !important;
  }

  .data-grid th {
    text-transform: none !important;
    letter-spacing: 0.02em !important;
  }

  ::-webkit-scrollbar {
    width: 10px !important;
    height: 10px !important;
  }

  ::-webkit-scrollbar-thumb {
    background: var(--color-background-elevation-4) !important;
    border: 2px solid var(--color-background) !important;
    border-radius: 999px !important;
  }

  ::-webkit-scrollbar-thumb:hover {
    background: var(--color-text-disabled) !important;
  }

  ::-webkit-scrollbar-track {
    background: transparent !important;
  }

  /* Chromium's own update nag and experiment badge are the most obviously
     "this is Chrome" pixels in the frame. Gupta never shows them. */
  .tabbed-pane-header-tab[aria-label="What's new"],
  .tabbed-pane-header-tab[aria-label="What's New"],
  .experiment-badge {
    display: none !important;
  }
`;

function looksLikeDevTools(contents) {
  if (!contents || contents.isDestroyed()) return false;
  try {
    const url = contents.getURL();
    if (typeof url === 'string' && url.startsWith('devtools://')) return true;
  } catch { /* destroyed mid-check */ }
  return false;
}

function skin(contents) {
  if (!looksLikeDevTools(contents)) return;
  // The devtools document reloads when the inspected target navigates, which
  // drops injected CSS; re-apply on every finished load.
  contents.on('did-finish-load', () => {
    if (contents.isDestroyed()) return;
    contents.insertCSS(DEVTOOLS_CSS).catch(() => {});
  });
  // DevTools' own tab strip/toolbar render before 'did-finish-load' can land
  // in some embeds; the early pass covers the first paint.
  if (!contents.isLoading()) {
    contents.insertCSS(DEVTOOLS_CSS).catch(() => {});
  }
}

function installDevToolsTheme() {
  app.on('web-contents-created', (_event, contents) => skin(contents));
}

module.exports = { installDevToolsTheme, DEVTOOLS_CSS };
