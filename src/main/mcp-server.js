'use strict';

// Built-in MCP bridge (main process). A localhost-only JSON-RPC/HTTP server
// lets MCP-capable AI clients control this browser. Every request needs the
// user-supplied BYOK bearer token; no request reaches a remote service.

const http = require('node:http');
const { randomUUID } = require('node:crypto');

const DEFAULT_PORT = 4317;
const PORT_TRIES = 10;
const MAX_CLIENTS = 10;
const MAX_BODY_BYTES = 1024 * 1024;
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
];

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
  const streams = new Set();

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
    const known = [...clients.values()].find((client) => client.name === name && client.version === version);
    if (known) {
      clients.set(sessionId, known);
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
          styles: { display: style.display, visibility: style.visibility, color: style.color,
            background: style.backgroundColor, fontSize: style.fontSize, width: style.width, height: style.height },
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
        .slice(0, ${limit}).map((el, index) => ({
          index,
          tag: el.tagName.toLowerCase(),
          id: String(el.id || '').slice(0, 100),
          className: String(el.className || '').slice(0, 200),
          text: String(el.innerText || el.textContent || '').trim().slice(0, 200),
        })))()`);
      return jsonResult({ count: Array.isArray(matches) ? matches.length : 0, matches: matches ?? [] });
    }
    if (name === 'get_accessibility_tree') {
      const limit = safeNumber(params.limit, 150, 1, 400);
      const nodes = await deps.runInTab(tabId, `(() => [...document.querySelectorAll('a,button,input,select,textarea,[role],[aria-label],[alt],[title]')]
        .slice(0, ${limit}).map((el) => ({
          tag: el.tagName.toLowerCase(),
          role: el.getAttribute('role') || (el.tagName === 'A' ? 'link' : el.tagName === 'BUTTON' ? 'button' : 'control'),
          label: el.getAttribute('aria-label') || el.getAttribute('alt') || el.getAttribute('title') || String(el.innerText || el.value || '').trim().slice(0, 120),
          disabled: el.disabled === true,
        })))()`);
      return jsonResult({ count: Array.isArray(nodes) ? nodes.length : 0, nodes: nodes ?? [] });
    }
    if (name === 'evaluate_js') {
      const expression = String(params.expression || '').slice(0, 8000);
      if (!expression.trim()) return errorResult('expression is required.');
      const result = await deps.runInTab(tabId, `Promise.resolve((${expression}))`);
      return jsonResult({ ok: true, value: result ?? null });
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
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'gupta-browser', version: '1.34.0' },
        },
      };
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
    if (!token || token.length < 16) return false;
    return req.headers.authorization === `Bearer ${token}`;
  }

  async function onRequest(req, res) {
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
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      streams.add(res);
      const keepAlive = setInterval(() => {
        if (!res.writableEnded) res.write(': keep-alive\n\n');
      }, 15000);
      req.on('close', () => {
        clearInterval(keepAlive);
        streams.delete(res);
      });
      return;
    }
    if (req.method === 'DELETE') {
      const sessionId = String(req.headers['mcp-session-id'] || '');
      if (sessionId && clients.delete(sessionId)) notifyClients();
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
    const sessionId = String(req.headers['mcp-session-id'] || randomUUID());
    const response = await handleMessage(message, sessionId);
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Mcp-Session-Id': sessionId,
    });
    res.end(response ? JSON.stringify(response) : '');
  }

  function stop() {
    if (server) {
      for (const stream of streams) stream.end();
      streams.clear();
      server.close();
      server = null;
      port = 0;
    }
    clients.clear();
    notifyClients();
  }

  function apply(settings) {
    const nextEnabled = settings?.mcpEnabled === true;
    const nextToken = typeof settings?.mcpToken === 'string' ? settings.mcpToken : '';
    if (nextToken) token = nextToken;
    const ready = nextEnabled && token.length >= 16;
    if (!ready) {
      if (server) stop();
      enabled = false;
      return status();
    }
    enabled = true;
    if (server) return status();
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
      tokenSet: token.length >= 16,
      maxClients: MAX_CLIENTS,
      clients: clientList(),
      setupPrompt: setupPrompt(),
    };
  }

  function revokeClients() {
    clients.clear();
    notifyClients();
  }

  function dispose() {
    stop();
  }

  return { apply, status, revokeClients, dispose };
}

module.exports = { createMcpService, MAX_CLIENTS, TOOLS };
