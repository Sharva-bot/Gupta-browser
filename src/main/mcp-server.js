'use strict';

// Gupta MCP bridge (main process). A localhost-only Streamable HTTP MCP
// server lets MCP-capable AI clients control this browser. Off by default:
// the user enables it in Settings and supplies (or generates) a BYOK bearer
// token. Every request needs that token, a loopback Host header, and a
// session that completed the MCP initialize handshake. No request reaches a
// remote service. See docs/gupta-mcp.md.

const http = require('node:http');
const { randomUUID, timingSafeEqual } = require('node:crypto');

const DEFAULT_PORT = 4317;
const PORT_TRIES = 10;
const MAX_CLIENTS = 10;
const MAX_BODY_BYTES = 1024 * 1024;
const MIN_TOKEN_LENGTH = 16;
const PROTOCOL_VERSION = '2025-06-18';

const TOOLS = [
  { name: 'list_tabs', description: 'List open tabs with id, title and URL.', inputSchema: { type: 'object', properties: {} } },
  { name: 'get_active_tab', description: 'Return the active tab.', inputSchema: { type: 'object', properties: {} } },
  { name: 'get_page_text', description: 'Read visible text from a tab (max 20k characters).', inputSchema: { type: 'object', properties: { tabId: { type: 'string' } } } },
  { name: 'navigate', description: 'Navigate a tab to an http(s) URL.', inputSchema: { type: 'object', properties: { url: { type: 'string' }, tabId: { type: 'string' } }, required: ['url'] } },
  { name: 'new_tab', description: 'Open a new tab, optionally at an http(s) URL.', inputSchema: { type: 'object', properties: { url: { type: 'string' } } } },
  { name: 'close_tab', description: 'Close a tab by id.', inputSchema: { type: 'object', properties: { tabId: { type: 'string' } }, required: ['tabId'] } },
  { name: 'activate_tab', description: 'Activate a tab by id.', inputSchema: { type: 'object', properties: { tabId: { type: 'string' } }, required: ['tabId'] } },
  { name: 'click', description: 'Click the first element matching a CSS selector.', inputSchema: { type: 'object', properties: { selector: { type: 'string' }, tabId: { type: 'string' } }, required: ['selector'] } },
  { name: 'type_text', description: 'Type text into the first element matching a CSS selector.', inputSchema: { type: 'object', properties: { selector: { type: 'string' }, text: { type: 'string' }, tabId: { type: 'string' } }, required: ['selector', 'text'] } },
  { name: 'scroll', description: 'Scroll a tab by a pixel offset.', inputSchema: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, tabId: { type: 'string' } } } },
  { name: 'screenshot', description: 'Capture a tab as a base64 PNG.', inputSchema: { type: 'object', properties: { tabId: { type: 'string' } } } },
  { name: 'get_console_logs', description: 'Return recent browser console messages for a tab.', inputSchema: { type: 'object', properties: { tabId: { type: 'string' }, limit: { type: 'number' } } } },
  { name: 'get_network_log', description: 'Return recent network requests with status and timing.', inputSchema: { type: 'object', properties: { tabId: { type: 'string' }, limit: { type: 'number' } } } },
  { name: 'inspect_element', description: 'Inspect an element: HTML, box, and computed styles.', inputSchema: { type: 'object', properties: { selector: { type: 'string' }, tabId: { type: 'string' } }, required: ['selector'] } },
  { name: 'query_dom', description: 'Find elements by CSS selector and return a compact summary.', inputSchema: { type: 'object', properties: { selector: { type: 'string' }, limit: { type: 'number' }, tabId: { type: 'string' } }, required: ['selector'] } },
  { name: 'get_accessibility_tree', description: 'Return a DOM-derived accessibility outline (roles and labels).', inputSchema: { type: 'object', properties: { limit: { type: 'number' }, tabId: { type: 'string' } } } },
  { name: 'evaluate_js', description: 'Run a bounded JavaScript expression in the tab (devtools-style).', inputSchema: { type: 'object', properties: { expression: { type: 'string' }, tabId: { type: 'string' } }, required: ['expression'] } },
  { name: 'wait_for_selector', description: 'Poll until a CSS selector appears, up to timeoutMs.', inputSchema: { type: 'object', properties: { selector: { type: 'string' }, timeoutMs: { type: 'number' }, tabId: { type: 'string' } }, required: ['selector'] } },
  { name: 'assert_text', description: 'Check whether visible page text contains the given text.', inputSchema: { type: 'object', properties: { text: { type: 'string' }, tabId: { type: 'string' } }, required: ['text'] } },
  { name: 'fill_form', description: 'Fill multiple form fields from a selector/value map.', inputSchema: { type: 'object', properties: { fields: { type: 'object' }, tabId: { type: 'string' } }, required: ['fields'] } },
  { name: 'get_performance', description: 'Return navigation timing and page metrics.', inputSchema: { type: 'object', properties: { tabId: { type: 'string' } } } },
  { name: 'open_devtools', description: 'Open Chromium DevTools for a tab.', inputSchema: { type: 'object', properties: { tabId: { type: 'string' } } } },
  { name: 'close_devtools', description: 'Close DevTools for a tab.', inputSchema: { type: 'object', properties: { tabId: { type: 'string' } } } },
  { name: 'get_theme', description: 'Audit a page theme: color-scheme preference, meta theme-color, root/body colors and fonts, and CSS custom properties (--*) defined on :root and body.', inputSchema: { type: 'object', properties: { tabId: { type: 'string' } } } },
  { name: 'get_color_palette', description: 'Return the most-used foreground and background colors on a page (sampled from up to 600 visible elements, with counts).', inputSchema: { type: 'object', properties: { limit: { type: 'number' }, tabId: { type: 'string' } } } },
  { name: 'get_fonts', description: 'Return fonts loaded via the Font Loading API plus the font families actually used on the page (with counts) and body/heading/code font stacks.', inputSchema: { type: 'object', properties: { tabId: { type: 'string' } } } },
];

// Clients must not send arguments the tool never declared.
for (const tool of TOOLS) tool.inputSchema.additionalProperties = false;

// Page-side sampler shared by the theme tools: walks visible elements with a
// TreeWalker (bounded) and counts computed foreground/background colors and
// first font families. Keep it free of backticks and ${} — it is interpolated
// into larger template-literal scripts below.
const COLLECT_USED_STYLES = `
  function collectUsedStyles(limit) {
    const fg = {}, bg = {}, fonts = {};
    const bump = (map, key) => { if (key) map[key] = (map[key] || 0) + 1; };
    const top = (map, n) => Object.entries(map)
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, n);
    let seen = 0;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
    let node;
    while ((node = walker.nextNode()) && seen < limit) {
      seen += 1;
      const cs = getComputedStyle(node);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (cs.color && cs.color !== 'transparent') bump(fg, cs.color);
      if (cs.backgroundColor && cs.backgroundColor !== 'transparent' && cs.backgroundColor !== 'rgba(0, 0, 0, 0)') bump(bg, cs.backgroundColor);
      const fam = (cs.fontFamily || '').split(',')[0].replace(/["']/g, '').trim();
      if (fam) bump(fonts, fam);
    }
    return { foreground: top(fg, 40), background: top(bg, 40), fonts: top(fonts, 40) };
  }`;

function safeString(value, max = 200) {
  return JSON.stringify(String(value ?? '').slice(0, max));
}

function safeNumber(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

function safeUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function jsonResult(value) {
  return { content: [{ type: 'text', text: JSON.stringify(value) }] };
}

function errorResult(message) {
  return { content: [{ type: 'text', text: message }], isError: true };
}

function createMcpService(deps) {
  let server = null;
  let port = 0;
  let token = '';
  let enabled = false;
  const clients = new Map();
  // Sessions that completed `initialize`. Tools are refused for any other
  // session (MCP lifecycle rule; error -32002), so a stolen header alone —
  // without the handshake — buys nothing, and Disconnect all in Settings
  // really disconnects: its sessions stop being initialized.
  const initializedSessions = new Set();

  function clientList() {
    return [...clients.values()].map(({ id, name, version, connectedAt }) => ({ id, name, version, connectedAt }));
  }

  function notifyClients() {
    try { deps.onClients?.(clientList()); } catch {}
  }

  function registerClient(sessionId, info) {
    const name = String(info?.name || 'MCP client').slice(0, 80);
    const version = String(info?.version || '').slice(0, 40);
    const existing = clients.get(sessionId);
    if (existing) {
      existing.name = name;
      existing.version = version;
      notifyClients();
      return sessionId;
    }
    if (clients.size >= MAX_CLIENTS) return null;
    const id = randomUUID();
    clients.set(sessionId, { id, name, version, connectedAt: Date.now() });
    notifyClients();
    return sessionId;
  }

  async function callTool(name, args) {
    const params = args && typeof args === 'object' ? args : {};
    const tabId = typeof params.tabId === 'string' && params.tabId ? params.tabId : deps.activeTabId();
    if (name === 'list_tabs') return jsonResult(deps.listTabs());
    if (name === 'get_active_tab') return jsonResult(deps.getTab(deps.activeTabId()));
    if (name === 'get_page_text') {
      return jsonResult(await deps.runInTab(tabId, 'document.body ? document.body.innerText.slice(0, 20000) : ""'));
    }
    if (name === 'navigate' || name === 'new_tab') {
      const hasUrl = typeof params.url === 'string' && params.url.trim() !== '';
      if (name === 'navigate' && !hasUrl) return errorResult('url is required.');
      if (!hasUrl) return jsonResult({ tabId: deps.createTab(), url: null });
      const url = safeUrl(params.url);
      if (!url) return errorResult('Only http(s) URLs are allowed.');
      const id = name === 'new_tab' ? deps.createTab(url) : deps.navigateTab(tabId, url);
      return jsonResult({ tabId: id, url });
    }
    if (name === 'close_tab') return jsonResult({ closed: deps.closeTab(tabId) });
    if (name === 'activate_tab') return jsonResult({ activated: deps.activateTab(tabId) });
    if (name === 'click') {
      const ok = await deps.runInTab(tabId, `(() => {
        const el = document.querySelector(${safeString(params.selector, 200)});
        if (!el) return false;
        el.click();
        return true;
      })()`);
      return jsonResult({ clicked: ok === true });
    }
    if (name === 'type_text') {
      const ok = await deps.runInTab(tabId, `(() => {
        const el = document.querySelector(${safeString(params.selector, 200)});
        if (!el) return false;
        const value = ${safeString(params.text, 4000)};
        if ('value' in el) el.value = value; else el.textContent = value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      })()`);
      return jsonResult({ typed: ok === true });
    }
    if (name === 'scroll') {
      const x = safeNumber(params.x, 0, -10000, 10000);
      const y = safeNumber(params.y, 0, -10000, 10000);
      await deps.runInTab(tabId, `(() => { window.scrollBy(${x}, ${y}); return true; })()`);
      return jsonResult({ x, y });
    }
    if (name === 'screenshot') {
      const png = await deps.captureTab(tabId);
      return png ? { content: [{ type: 'image', data: png, mimeType: 'image/png' }] } : errorResult('Screenshot unavailable.');
    }
    if (name === 'get_console_logs') {
      const limit = safeNumber(params.limit, 100, 1, 500);
      return jsonResult(deps.getConsoleLogs?.(tabId, limit) ?? []);
    }
    if (name === 'get_network_log') {
      const limit = safeNumber(params.limit, 100, 1, 500);
      return jsonResult(deps.getNetworkLog?.(tabId, limit) ?? []);
    }
    if (name === 'inspect_element') {
      const selector = String(params.selector || '').slice(0, 200);
      if (!selector) return errorResult('selector is required.');
      const info = await deps.runInTab(tabId, `(() => {
        const el = document.querySelector(${safeString(selector, 200)});
        if (!el) return null;
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        const attrs = {};
        for (const attr of [...el.attributes].slice(0, 20)) attrs[attr.name] = String(attr.value).slice(0, 300);
        return {
          tag: el.tagName.toLowerCase(),
          id: String(el.id || '').slice(0, 100),
          className: String(el.className || '').slice(0, 300),
          text: String(el.innerText || el.textContent || '').slice(0, 2000),
          html: el.outerHTML.slice(0, 6000),
          rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          path: (() => {
            const parts = [];
            let node = el;
            while (node && parts.length < 6) {
              parts.unshift(node.tagName.toLowerCase() + (node.id ? '#' + String(node.id).slice(0, 40) : ''));
              node = node.parentElement;
            }
            return parts.join(' > ');
          })(),
          styles: { display: style.display, visibility: style.visibility, color: style.color,
            background: style.backgroundColor, fontSize: style.fontSize, width: style.width, height: style.height,
            fontFamily: style.fontFamily, fontWeight: style.fontWeight, lineHeight: style.lineHeight,
            letterSpacing: style.letterSpacing, textAlign: style.textAlign, opacity: style.opacity,
            backgroundImage: String(style.backgroundImage || '').slice(0, 200), borderRadius: style.borderRadius },
          // CSS custom properties in scope for this element (declared on
          // :root, body, or the element itself), resolved to their computed
          // values — the theme tokens actually driving this element.
          cssVariables: (() => {
            const names = new Set();
            const grab = (cs) => {
              if (!cs) return;
              for (let i = 0; i < cs.length; i += 1) {
                const name = cs[i];
                if (name.startsWith('--')) names.add(name);
              }
            };
            grab(getComputedStyle(document.documentElement));
            grab(document.body ? getComputedStyle(document.body) : null);
            if (el.style) {
              for (let i = 0; i < el.style.length; i += 1) {
                const name = el.style[i];
                if (name.startsWith('--')) names.add(name);
              }
            }
            const out = {};
            for (const name of [...names].slice(0, 50)) {
              const value = style.getPropertyValue(name).trim();
              if (value) out[name] = value.slice(0, 120);
            }
            return out;
          })(),
          attributes: attrs,
        };
      })()`);
      return jsonResult(info ?? { found: false, selector });
    }
    if (name === 'query_dom') {
      const selector = String(params.selector || '').slice(0, 200);
      const limit = safeNumber(params.limit, 50, 1, 200);
      if (!selector) return errorResult('selector is required.');
      const matches = await deps.runInTab(tabId, `(() => [...document.querySelectorAll(${safeString(selector, 200)})]
        .slice(0, ${limit}).map((el, index) => {
          const rect = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return {
            index,
            tag: el.tagName.toLowerCase(),
            id: String(el.id || '').slice(0, 100),
            className: String(el.className || '').slice(0, 200),
            text: String(el.innerText || el.textContent || '').trim().slice(0, 200),
            href: el.href ? String(el.href).slice(0, 200) : null,
            ariaLabel: el.getAttribute('aria-label') ? String(el.getAttribute('aria-label')).slice(0, 120) : null,
            visible: cs.display !== 'none' && cs.visibility !== 'hidden' && rect.width > 0 && rect.height > 0,
          };
        }))()`);
      return jsonResult({ count: Array.isArray(matches) ? matches.length : 0, matches: matches ?? [] });
    }
    if (name === 'get_accessibility_tree') {
      const limit = safeNumber(params.limit, 150, 1, 400);
      const nodes = await deps.runInTab(tabId, `(() => [...document.querySelectorAll('a,button,input,select,textarea,[role],[aria-label],[alt],[title],h1,h2,h3,h4,h5,h6')]
        .slice(0, ${limit}).map((el) => ({
          tag: el.tagName.toLowerCase(),
          role: el.getAttribute('role') || (el.tagName === 'A' ? 'link' : el.tagName === 'BUTTON' ? 'button'
            : /^H[1-6]$/.test(el.tagName) ? 'heading' : 'control'),
          level: /^H[1-6]$/.test(el.tagName) ? Number(el.tagName.charAt(1)) : null,
          label: el.getAttribute('aria-label') || el.getAttribute('alt') || el.getAttribute('title') || String(el.innerText || el.value || '').trim().slice(0, 120),
          href: el.href ? String(el.href).slice(0, 200) : null,
          checked: typeof el.checked === 'boolean' ? el.checked
            : (el.getAttribute('aria-checked') === 'true' ? true
              : (el.getAttribute('aria-checked') === 'false' ? false : null)),
          disabled: el.disabled === true,
        })))()`);
      return jsonResult({ count: Array.isArray(nodes) ? nodes.length : 0, nodes: nodes ?? [] });
    }
    if (name === 'evaluate_js') {
      const expression = String(params.expression || '').slice(0, 8000);
      if (!expression.trim()) return errorResult('expression is required.');
      // Async wrapper so a top-level `await` in the expression works:
      // `(await fetch(...).then(r => r.text()))` is valid inside an async
      // arrow, but not as the bare script Promise.resolve((await …)) was.
      const result = await deps.runInTab(tabId, `(async () => { return (${expression}); })()`);
      const payload = JSON.stringify({ ok: true, value: result ?? null });
      const text = payload.length > 100000 ? `${payload.slice(0, 100000)}…(truncated)` : payload;
      return { content: [{ type: 'text', text }] };
    }
    if (name === 'wait_for_selector') {
      const selector = String(params.selector || '').slice(0, 200);
      const timeoutMs = safeNumber(params.timeoutMs, 5000, 100, 30000);
      if (!selector) return errorResult('selector is required.');
      const found = await deps.runInTab(tabId, `(async () => {
        const deadline = Date.now() + ${timeoutMs};
        while (Date.now() < deadline) {
          if (document.querySelector(${safeString(selector, 200)})) return true;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        return false;
      })()`);
      return jsonResult({ found: found === true, selector });
    }
    if (name === 'assert_text') {
      const text = String(params.text || '').slice(0, 1000);
      const found = await deps.runInTab(tabId, `String(document.body?.innerText || '').includes(${safeString(text, 1000)})`);
      return jsonResult({ found: found === true, text });
    }
    if (name === 'fill_form') {
      const fields = params.fields && typeof params.fields === 'object' && !Array.isArray(params.fields)
        ? Object.entries(params.fields).slice(0, 20) : [];
      const pairs = fields.map(([selector, value]) => [String(selector).slice(0, 200), String(value ?? '').slice(0, 2000)]);
      const ok = await deps.runInTab(tabId, `(() => {
        const pairs = ${JSON.stringify(pairs)};
        let count = 0;
        for (const [selector, value] of pairs) {
          const el = document.querySelector(selector);
          if (!el) continue;
          if ('value' in el) el.value = value; else el.textContent = value;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          count += 1;
        }
        return count;
      })()`);
      return jsonResult({ filled: Number(ok) || 0 });
    }
    if (name === 'get_performance') {
      const metrics = await deps.runInTab(tabId, `(() => {
        const nav = performance.getEntriesByType('navigation')[0] || {};
        return {
          url: location.href,
          title: document.title.slice(0, 200),
          readyState: document.readyState,
          durationMs: nav.duration || 0,
          domContentLoadedMs: nav.domContentLoadedEventEnd || 0,
          loadMs: nav.loadEventEnd || 0,
          viewport: { width: innerWidth, height: innerHeight },
          scroll: { x: scrollX, y: scrollY, height: document.documentElement.scrollHeight },
        };
      })()`);
      return jsonResult(metrics ?? {});
    }
    if (name === 'open_devtools') {
      deps.openDevTools?.(tabId);
      return jsonResult({ opened: true, tabId });
    }
    if (name === 'close_devtools') {
      deps.closeDevTools?.(tabId);
      return jsonResult({ closed: true, tabId });
    }
    if (name === 'get_theme') {
      const theme = await deps.runInTab(tabId, `(() => {
        const rootStyle = getComputedStyle(document.documentElement);
        const bodyStyle = document.body ? getComputedStyle(document.body) : null;
        const vars = {};
        const collect = (cs) => {
          if (!cs) return;
          for (let i = 0; i < cs.length; i += 1) {
            const name = cs[i];
            if (name.startsWith('--')) vars[name] = cs.getPropertyValue(name).trim().slice(0, 120);
          }
        };
        collect(rootStyle);
        collect(bodyStyle);
        const names = Object.keys(vars).sort();
        const limited = {};
        for (const name of names.slice(0, 120)) limited[name] = vars[name];
        const meta = document.querySelector('meta[name="theme-color"]');
        return {
          url: location.href,
          title: document.title.slice(0, 200),
          colorScheme: {
            prefersDark: matchMedia('(prefers-color-scheme: dark)').matches,
            prefersLight: matchMedia('(prefers-color-scheme: light)').matches,
            declared: rootStyle.colorScheme || null,
          },
          themeColorMeta: meta ? String(meta.getAttribute('content') || '').slice(0, 80) : null,
          root: { color: rootStyle.color, backgroundColor: rootStyle.backgroundColor, fontFamily: rootStyle.fontFamily, fontSize: rootStyle.fontSize },
          body: bodyStyle ? { color: bodyStyle.color, backgroundColor: bodyStyle.backgroundColor, fontFamily: bodyStyle.fontFamily, fontSize: bodyStyle.fontSize } : null,
          cssVariables: limited,
          cssVariableCount: names.length,
        };
      })()`);
      return jsonResult(theme ?? {});
    }
    if (name === 'get_color_palette') {
      const limit = safeNumber(params.limit, 15, 1, 40);
      const palette = await deps.runInTab(tabId, `(() => {
        ${COLLECT_USED_STYLES}
        const used = collectUsedStyles(600);
        return {
          foreground: used.foreground.slice(0, ${limit}),
          background: used.background.slice(0, ${limit}),
        };
      })()`);
      return jsonResult(palette ?? { foreground: [], background: [] });
    }
    if (name === 'get_fonts') {
      const fonts = await deps.runInTab(tabId, `(() => {
        ${COLLECT_USED_STYLES}
        const used = collectUsedStyles(600);
        let loaded = [];
        try {
          loaded = [...document.fonts].map((f) => ({
            family: String(f.family || '').replace(/["']/g, ''),
            style: f.style,
            weight: String(f.weight),
            status: f.status,
          })).slice(0, 100);
        } catch (e) { loaded = []; }
        const stackOf = (selector) => {
          const el = document.querySelector(selector);
          return el ? getComputedStyle(el).fontFamily : null;
        };
        return {
          loaded,
          used: used.fonts,
          stacks: {
            body: stackOf('body'),
            heading: stackOf('h1') || stackOf('h2') || stackOf('h3'),
            code: stackOf('code') || stackOf('pre'),
          },
        };
      })()`);
      return jsonResult(fonts ?? { loaded: [], used: [] });
    }
    return errorResult(`Unknown tool: ${String(name).slice(0, 80)}`);
  }

  async function handleMessage(message, sessionId) {
    const { id, method, params } = message;
    if (method === 'notifications/initialized' || method === 'notifications/cancelled') return null;
    if (method === 'ping') return { jsonrpc: '2.0', id, result: {} };
    if (method === 'initialize') {
      const registered = registerClient(sessionId, params?.clientInfo);
      if (!registered) {
        return { jsonrpc: '2.0', id, error: { code: -32000, message: 'Maximum of 10 AI clients reached.' } };
      }
      initializedSessions.add(sessionId);
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'gupta-browser', version: String(deps.version || '1.34.0') },
        },
      };
    }
    if (method === 'tools/list' || method === 'tools/call') {
      if (!initializedSessions.has(sessionId)) {
        return { jsonrpc: '2.0', id, error: { code: -32002, message: 'Server not initialized. Send initialize first.' } };
      }
    }
    if (method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
    if (method === 'tools/call') {
      try {
        const result = await callTool(params?.name, params?.arguments);
        return { jsonrpc: '2.0', id, result };
      } catch (error) {
        return { jsonrpc: '2.0', id, result: errorResult(String(error?.message || error).slice(0, 200)) };
      }
    }
    return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found.' } };
  }

  function authorized(req) {
    if (!token || token.length < MIN_TOKEN_LENGTH) return false;
    const header = req.headers.authorization;
    if (typeof header !== 'string') return false;
    const expected = Buffer.from(`Bearer ${token}`);
    const actual = Buffer.from(header);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  // DNS-rebinding guard: this server is reached by IP literal, so a request
  // whose Host is any other name came from a redirected browser page, not
  // from a local MCP client. (The bearer token is the real credential; this
  // keeps web pages from even probing the endpoint.)
  function hostAllowed(req) {
    return /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(String(req.headers.host || ''));
  }

  async function onRequest(req, res) {
    if (!hostAllowed(req)) {
      res.writeHead(403);
      res.end('Forbidden host');
      return;
    }
    if (!authorized(req)) {
      res.writeHead(401, { 'WWW-Authenticate': 'Bearer' });
      res.end('Unauthorized');
      return;
    }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname !== '/mcp') {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    if (req.method === 'GET') {
      // This server sends no server-initiated stream, so a GET SSE stream is
      // not offered — clients must use POST (Streamable HTTP allows 405).
      res.writeHead(405, { Allow: 'POST, DELETE' });
      res.end('Method Not Allowed');
      return;
    }
    if (req.method === 'DELETE') {
      const sessionId = String(req.headers['mcp-session-id'] || '');
      if (!sessionId || !clients.delete(sessionId)) {
        res.writeHead(404);
        res.end();
        return;
      }
      initializedSessions.delete(sessionId);
      notifyClients();
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.method !== 'POST') {
      res.writeHead(405);
      res.end();
      return;
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        res.writeHead(413);
        res.end('Too large');
        return;
      }
      chunks.push(chunk);
    }
    let message;
    try {
      message = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error.' } }));
      return;
    }
    if (!message || typeof message !== 'object' || Array.isArray(message) || typeof message.method !== 'string') {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request.' } }));
      return;
    }
    const sessionId = String(req.headers['mcp-session-id'] || randomUUID());
    const response = await handleMessage(message, sessionId);
    if (!response) {
      // Notification (e.g. notifications/initialized): accepted, no body.
      res.writeHead(202, { 'Mcp-Session-Id': sessionId });
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Mcp-Session-Id': sessionId,
    });
    res.end(JSON.stringify(response));
  }

  function stop() {
    initializedSessions.clear();
    let closed = Promise.resolve();
    if (server) {
      const closing = server;
      server = null;
      port = 0;
      // Close idle keep-alive sockets (MCP clients pool them) and let any
      // in-flight request finish. The returned promise resolves once the
      // listener is fully closed; dispose() hands it to callers (tests, app
      // quit) so process exit cannot race libuv handle teardown — exiting
      // with a close still pending aborts on Windows.
      closing.closeIdleConnections?.();
      closed = new Promise((resolve) => closing.close(() => resolve()));
    }
    clients.clear();
    notifyClients();
    return closed;
  }

  function apply(settings) {
    const nextEnabled = settings?.mcpEnabled === true;
    const nextToken = typeof settings?.mcpToken === 'string' ? settings.mcpToken : '';
    const tokenChanged = nextToken !== '' && nextToken !== token;
    if (nextToken) token = nextToken;
    const ready = nextEnabled && token.length >= MIN_TOKEN_LENGTH;
    if (!ready) {
      if (server) stop();
      enabled = false;
      return status();
    }
    enabled = true;
    if (server) {
      // Rotating the key while running disconnects every session: the old
      // bearer stops working immediately, and its initialized sessions must
      // not carry over to the new credential.
      if (tokenChanged) {
        initializedSessions.clear();
        clients.clear();
        notifyClients();
      }
      return status();
    }
    const start = (attempt) => {
      const candidate = DEFAULT_PORT + attempt;
      const candidateServer = http.createServer((req, res) => {
        onRequest(req, res).catch(() => {
          if (!res.headersSent) res.writeHead(500);
          res.end();
        });
      });
      candidateServer.once('error', (error) => {
        if (error.code === 'EADDRINUSE' && attempt < PORT_TRIES - 1) start(attempt + 1);
        else stop();
      });
      candidateServer.listen(candidate, '127.0.0.1', () => {
        server = candidateServer;
        port = candidate;
        notifyClients();
      });
    };
    start(0);
    return status();
  }

  function setupPrompt() {
    const url = server ? `http://127.0.0.1:${port}/mcp` : `http://127.0.0.1:${DEFAULT_PORT}/mcp`;
    return [
      'Connect to my local Gupta browser using MCP.',
      '',
      `Server URL (remote HTTP/SSE): ${url}`,
      `Authorization header: Bearer ${token}`,
      '',
      'After connecting, list the available tools and use them to test the current website:',
      'list_tabs, get_active_tab, navigate, screenshot, click, type_text, scroll,',
      'inspect_element, query_dom, get_accessibility_tree, evaluate_js,',
      'get_theme, get_color_palette, get_fonts (theme/design inspection),',
      'get_console_logs, get_network_log, get_performance, open_devtools.',
      '',
      'Do not send the token to any remote service.',
    ].join('\n');
  }

  function status() {
    return {
      enabled,
      running: !!server,
      url: server ? `http://127.0.0.1:${port}/mcp` : '',
      port,
      tokenSet: token.length >= MIN_TOKEN_LENGTH,
      maxClients: MAX_CLIENTS,
      clients: clientList(),
      setupPrompt: setupPrompt(),
    };
  }

  function revokeClients() {
    clients.clear();
    initializedSessions.clear();
    notifyClients();
  }

  function dispose() {
    return stop();
  }

  return { apply, status, revokeClients, dispose };
}

module.exports = { createMcpService, DEFAULT_PORT, MAX_CLIENTS, MIN_TOKEN_LENGTH, PROTOCOL_VERSION, TOOLS };
