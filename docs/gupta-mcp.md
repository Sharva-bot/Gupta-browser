# Gupta MCP

Gupta includes an optional, local-only **MCP server** (Model Context Protocol,
Streamable HTTP) so an MCP-capable AI client — for example Claude Code, the
MCP Inspector, or your own script — can inspect and drive the pages you have
open: list and switch tabs, read page text, click, type, fill forms, evaluate
JavaScript, screenshot, and read console/network/performance data.

It is **off by default**. Nothing is sent to a remote service by Gupta, and
the server only ever listens on `127.0.0.1`.

## Turn it on

1. Open **Settings → Privacy & Security → Gupta MCP**.
2. Toggle **Enable MCP server** on.
3. Set your key:
   - click **Generate key** (32 random bytes, created on this device), or
   - type your own secret of at least 16 characters and click **Save key**.
4. Click **Copy setup prompt** and paste it into your AI client (or copy the
   URL + header below into its MCP settings).

The endpoint is `http://127.0.0.1:4317/mcp`. If that port is taken, Gupta
tries the next ports (4318, 4319, …) and the Settings card shows the actual
URL. The key is stored only on this device (in Gupta's local settings file),
is never synced, and is never shown again after you leave the Settings page —
if you lose it, generate a new one.

## Connect a client

Claude Code:

```sh
claude mcp add --transport http gupta http://127.0.0.1:4317/mcp \
  --header "Authorization: Bearer YOUR_KEY"
```

Generic MCP client config (remote/Streamable HTTP transport):

```json
{
  "mcpServers": {
    "gupta": {
      "type": "http",
      "url": "http://127.0.0.1:4317/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_KEY"
      }
    }
  }
}
```

Then ask the client to list Gupta's tools and use them. A standard client
performs the MCP handshake (its `initialize` request), which Gupta requires
before it answers `tools/list` or `tools/call`.

## Security model

- **Localhost only.** The server binds `127.0.0.1`; requests with a
  non-loopback `Host` header are refused (DNS-rebinding guard).
- **Bearer key required on every request**, compared in constant time.
  There is no anonymous access.
- **Initialize handshake required.** Tool calls are refused (`-32002`) for
  sessions that have not completed `initialize` on this server.
- **Token rotation disconnects.** Saving a new key while the server runs
  drops every connected client immediately; the old key stops working.
- **Settings → Disconnect all** ends every connected client session.
- **At most 10 clients** can be connected at once; the Settings card lists
  them by the name/version they reported at handshake.
- **Off means stopped.** Turning the toggle off closes the listener; a key
  shorter than 16 characters never starts it.

Treat the key like a password: anyone who has it **and** can reach
`127.0.0.1` on this machine can read your open pages and run JavaScript in
them (including `evaluate_js`). Only connect clients you trust, and turn the
server off when you are done.

## Tools

Tabs: `list_tabs`, `get_active_tab`, `navigate`, `new_tab`, `close_tab`,
`activate_tab`.

Page reading: `get_page_text`, `inspect_element`, `query_dom`,
`get_accessibility_tree`, `get_performance`, `get_console_logs`,
`get_network_log`, `screenshot`, `assert_text`.

Theme/design inspection: `get_theme` (color-scheme preference, meta
theme-color, `:root`/body colors and fonts, and the CSS custom properties
`--*` the page defines), `get_color_palette` (most-used foreground/background
colors sampled from visible elements, with counts), and `get_fonts`
(Font Loading API list plus families actually used, with counts, and
body/heading/code font stacks). `inspect_element` also returns the element's
ancestor path, expanded computed styles (font family/weight, line height,
opacity, background image, …), and the CSS custom properties in scope for
that element resolved to their computed values. `query_dom` matches now
include link `href`, `aria-label`, and visibility; the accessibility tree
includes headings (with `level`), links, and `checked` state.

Page driving: `click`, `type_text`, `fill_form`, `scroll`, `wait_for_selector`,
`evaluate_js` (devtools-style expression; top-level `await` is supported).

DevTools: `open_devtools`, `close_devtools`.

Notes:

- `tabId` is optional on tab-scoped tools and defaults to the active tab.
- `navigate`/`new_tab` accept only `http:`/`https:` URLs; `new_tab` without a
  URL opens a blank new-tab page.
- `evaluate_js` runs in the page with the user's privileges — that is the
  point of the tool, and why the key must stay secret.

## Troubleshooting

- **401 Unauthorized** — the `Authorization: Bearer …` header is missing or
  the key changed. Re-copy the setup prompt from Settings.
- **-32002 Server not initialized** — the client called a tool without first
  completing `initialize`, or its session was disconnected (token rotation or
  *Disconnect all*). Reconnect the client.
- **405 on GET** — expected; this server uses POST only and offers no GET
  stream.
- **Wrong port in config** — read the live URL from the Settings card status
  line; port 4317 may be occupied by another app.
