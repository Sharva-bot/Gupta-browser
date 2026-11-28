# Marked Boxes (on-device dictation targets) — design, 2026-10-20

Status: draft for owner approval. Written per the user request: "imagine a
Wispr Flow-like feature in a browser, but I have to select the text box every
time I visit a new website — I mark the text box, and then every time I open
that website I can press a button and bam." Engine choice (option 1,
on-device) was explicitly proposed and chosen in-conversation.

## What it is

Per-origin dictation targets. On any website the user marks one text box
(input/textarea/contenteditable) once. On every later visit to that origin,
dictation mic affordances appear (Island pill + global shortcut), and dictated
text lands in the marked box — no re-selecting, no re-marking.

Name in UI: **Marked Boxes**. Internal ids: `marks` / `markedBoxes`.

## Marking (once per site)

- Entry: a context-menu item **"Mark this text box"** on form fields, plus an
  equivalent action surfaced from the shield popover while focus is in a field
  (exact placement chosen during menu work; both funnel into one handler).
- A world-999 isolated main-frame helper (same pattern as the capture
  indicator's main-world script and the truthful permissions shim — session
  preloads reach only main frames; iframes are out of scope for marking) draws
  a hover highlight over candidate fields; clicking saves the mark.
- Only one mark per origin. Marking again replaces the previous mark.
- Marks are display-only overlays drawn by the helper (position: fixed,
  pointer-events: none, z-index above content). Numbers/colors reuse existing
  accent tokens; no new :root tokens (substrate rule).

## What is stored

`marks.json`, a `JsonStore` feature file in `userData` (never synced, never in
private sessions — private tabs are excluded from marks entirely):

```
{ version: 1,
  marks: { <origin>: { id, savedAt, selector: {...} } } }
```

`selector` is a robust chain, resolved with graceful fallback at recall time:
1. `#id`, if the field has a stable-looking id,
2. `name` / `aria-label` / placeholder match,
3. DOM index among matching-tag fields (last resort, re-anchored each visit).

A mark stores no page content, no URL path (origin only), and no audio ever.

## Recall (every future visit)

- On load of a marked origin's main frame, the helper re-resolves the mark and
  asks main for its config over the existing trusted channel pattern; only
  `marks:state` (has-mark boolean, one per origin) crosses.
- UI affordances: an **Island mic pill** appears next to the shield count
  only on marked origins, styled with `pill-chip`/`chip-pop-*` patterns; and
  the global shortcut **Ctrl+Shift+D** (Mac: ⌘⇧D) toggles a dictation pass.
- Both paths toggle the same engine; Escape cancels; a second press stops and
  finalizes.

## Dictation engine (chosen: on-device)

**whisper.cpp compiled to WASM/N-API, loaded lazily, model bundled.**

- Tiny quantized model target: `~90–190MB` on-disk in the package if bundled,
  or downloaded-on-first-use with hash pinning through the same release-input
  discipline as the blocker snapshots (bundled is the recommendation; exact
  model + size decided at build time).
- First press of the pill in a session initializes the engine lazily; the
  chip shows a spinner state, subsequent presses are instant.
- Transcription runs in the main process utility lane; audio is captured with
  `getUserMedia` in the isolated helper world, piped to main only as raw PCM
  frames, never written to disk, never logged, never sent anywhere.
- Partial results stream into the marked box live (respeaking is append-only
  finalized text + provisional tail, like Wispr Flow's feel).
- Plain `#longitude` guard: engine files are hash-verified at load; a
  mismatch, hardware failure, or any engine error fails closed — the pill
  shows a "Dictation unavailable" chip state and the system still works for
  typing. No cloud fallback in v1.

## Fill mechanics

- The helper focuses the marked field, then inserts text with the standard
  React/Vue-safe event sequence (`input` event + native setter trick, and
  `execCommand('insertText')` for contenteditable), matching what real typing
  produces. The field is NOT autofilled — nothing happens until the user
  presses the mic.
- If the mark no longer resolves (page redesign), the pill hides and the
  mark is silently pruned at next mark-write.

## Permissions & platform surface

- Mic access for the helper world flows through the existing
  `permissions.js` grant path with a new surface string ("dictate into the
  marked text box"); remembered per origin like capture, revocable from site
  settings.
- The `capture` indicator treats an active dictation as a capture in use
  (`tab.capturing` / chip) so users always see mic truth.
- Global shortcut registered through the existing native-menu shortcut
  plumbing; listed in Shortcuts page and the `/` palette.

## Copy & i18n

New keys under `markedBoxes.*` (mark prompt, pill states, settings row
"On/off", error chip). Guarded-file copy rules apply; every language in the
same change with `copy:build` + `--ack`.

## Privacy guarantees (release-claim level)

- Audio never leaves the device, is never persisted, and dies with the pass.
- Marks contain no page content and are local-only; cleared with site data
  and by Settings → Privacy "Clear marked text boxes".
- No telemetry event includes audio, transcripts, or marked-site origins.

## Non-goals for v1

- Cloud providers (Wispr-grade accuracy) — revisit under explicit owner /
  privacy review only.
- Multiple marks per site, marking inside iframes, marks inside private
  tabs, auto-open on load (activation is manual only).

## Spec-breakdown build order

1. `marks.js` pure module (store shape, selector chain, prune) + unit tests.
2. Main IPC: `marks:mark-start` (helper bootstrap), `marks:save`, `marks:state`
   — via `browser-api/contract.json` (single object params, channel rule
   `a:b` only), `browser-api:build` + `:check`, audit-inventory entries.
3. Helper main-world inline script in a new `marks-preload.js` (same vm-test
   discipline as capture-mainworld).
4. Engine integration step is its own reviewed release input (native/WASM
   binary, size, hash pinning, CodeQL + platform acceptance like uBO).
5. UI: island pill states, settings row, shortcuts page, context menu.
