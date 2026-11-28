# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Electron desktop application (macOS/Windows/Linux) whose entire interface is
HTML/CSS/JS. `spec/` retains scaffolding for a future native iOS/Android port;
those apps do not exist yet and the desktop app remains the reference
implementation.

## Users

The owner, Sharva Gavalkar, as the sole user of a personal browser. The job:
day-to-day browsing in a minimal, beautiful, custom-chrome browser that he
fully controls and can extend for himself. No external user base is confirmed
today, and future work must not assume public distribution, onboarding funnels,
or multi-user needs.

## Product Purpose

Gupta is a personal fork of the Blanc browser (upstream v1.34.0) — a minimal
Electron browser shell with a custom-drawn "Island" chrome (a single floating
command pill instead of a traditional tab strip + toolbar) and built-in
ad/tracker blocking wired in at the network layer, independent of the
extension store. It exists so its owner can browse in a minimal, ownable
browser and shape its look and interaction to his own taste.

## Positioning

Deliberately undecided. The owner answered "not sure yet" when asked how far
Gupta should diverge from upstream Blanc. Until that changes, treat Gupta as a
preserve-and-extend project: keep the incumbent product truth, functions, and
Island design, and add only explicitly requested changes; do not invent a new
market position or a distinct product identity.

## Operating Context

- Single maintainer, developed locally on Windows; upstream is a macOS-oriented
  Electron project with a large guarded substrate.
- The repo enforces single-source-of-truth substrates kept in lockstep with the
  desktop code: design tokens (`tokens/`), settings enums/defaults
  (`settings-schema/`), interface copy (`copy/messages/` + `copy/build.mjs`
  ack pipeline), the `window.browserAPI` contract (`browser-api/`), plus adblock
  and dark-reader freshness guards, all gated by `npm run substrate:check` and
  `npm run lint`.
- Desktop acceptance, unit, and packaged tests exist and are expected to stay
  green; the copy pipeline requires re-acking changed English strings per locale.
- The Patron tier was removed from this fork: no entitlement modules, settings,
  activation UI, or substrates remain. Upstream telemetry, sync, and updater
  code still reference Blanc infrastructure; their disposition for Gupta is not
  yet decided.

## Capabilities and Constraints

Shipped (inherited from the fork): Island chrome, favorites, history, downloads,
settings, slash commands, Quick Switcher, private tabs, tab groups, spaces,
profiles, Quiet Tabs, reopen-closed-tab, capture indicator, permission policy,
an optional managed uBlock Origin provider, plus the four start-page layouts
and time-of-day wallpapers and clock fonts.

Shipped (built in this fork): a hand-drawn cursor system (System/Ink/Snow/
Sunrise sets, live-switchable, **System is the default** — custom cursors stay
off until the owner opts in); a hand-drawn hairline assistant marker; frosted
glass as the only chrome appearance (liquid glass and plain modes were
removed at the owner's direction); a top-right Favorites button and an AI
"bot" quick-ask popup (Groq-backed, hardcoded key, answers capped at two
sentences); theme-aware frosted-glass tokens so dark mode never renders
white-on-white chrome; tab group palette colors (nine named colors,
context-menu picker, colored hairline under pill dots and group headers,
persisted across sessions, workspaces, and close-group reopen); a
drag-one-pill-dot-onto-another group handoff that opens the native group
menu; the Ctrl+G "New Group…" shortcut; and slim frosted custom scrollbars on
chrome surfaces and internal pages.

Requested (not yet built): five selectable tab navigation layouts; a
Ctrl+Shift+Tab MRU switcher, already implemented behind Ctrl+Alt+V as an
"always chosen layout" but not yet enabled as a general setting.

Confirmed constraints: it is a fork, so upstream naming (`blanc://` scheme,
`bowserPages` bridge, internal identifiers) may persist internally while
user-facing surfaces say Gupta; the flat-serving constraint means internal page
assets must live flush in `src/renderer/pages/`; the desktop CSS is guarded, not
generated, so substrate JSON must change alongside desktop CSS/JS or
`substrate:check` fails. The product name runs Node's tm tests under the runner
`npm.cmd run` (npm is blocked by ExecutionPolicy); PowerShell 5.1 only.

## Brand Commitments

- Product name: **Gupta** (owner's chosen name; package `name`/`productName`
  already set to Gupta). Voice and casing beyond the name are not yet fixed.
- Attribution: "Independent browser by Sharva Gavalkar."
- The incumbent identity is the Island chrome and the Sunrise mark/theme from
  the Blanc lineage; whether Gupta keeps or replaces that visual identity is
  undecided (see Positioning) and belongs to later visual-world work, not here.

## Evidence on Hand

A complete, working incumbent implementation in this repository (the forked
Blanc v1.34.0 source), including its design tokens, generated mobile artifacts,
copy catalogs, tests, and the Sunrise brand assets. No user testimonials,
metrics, or public-release evidence are on hand; future work must not fabricate
any.

## Product Principles

1. Preserve the incumbent product truth, functions, and constraints; change only
   what the owner explicitly asks for.
2. Personal-scale by default: optimize for one owner's daily use, not a public
   user base, until that changes.
3. Keep the single-source-of-truth substrates and their checks green on every
   change; never hand-edit generated files.
4. Minimal, ownable, and beautiful over feature breadth.
5. Honest branding: user-facing surfaces say Gupta, while internal/upstream
   identifiers that carry compatibility or release identity may remain.
