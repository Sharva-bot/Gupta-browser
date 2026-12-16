const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const {
  createMcpService,
  MAX_CLIENTS,
  MIN_TOKEN_LENGTH,
  TOOLS,
} = require('../../src/main/mcp-server');

const deps = {
  version: '9.9.9',
  lastScript: '',
  listTabs: () => [],
  activeTabId: () => null,
  getTab: () => null,
  activateTab: () => false,
  createTab: () => 'tab-new',
  closeTab: () => false,
  navigateTab: () => null,
  runInTab: async (id, script) => {
    deps.lastScript = script;
    if (script.includes('used.foreground.slice')) return { foreground: [], background: [] };
    if (script.includes('document.fonts')) return { loaded: [], used: [], stacks: {} };
    if (script.includes('collectUsedStyles')) return { foreground: [], background: [], fonts: [] };
    return null;
  },
  captureTab: async () => null,
};

// Deliberately not global fetch: its pooled keep-alive agent leaves closing
// libuv handles behind, and `node --test --force-exit` then aborts on
// Windows (UV_HANDLE_CLOSING assertion). agent:false + Connection: close
// leaves nothing pooled on either side.
function request(url, { method = 'POST', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const req = http.request({
      hostname: target.hostname,
      port: target.port,
      path: target.pathname,
      method,
      agent: false,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Connection: 'close', ...headers },
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch { /* plain-text bodies (401/405) */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (body !== undefined) req.write(typeof body === 'string' ? body : JSON.stringify(body));
    req.end();
  });
}

test('MCP tool surface covers browsing and full-control actions', () => {
  const names = TOOLS.map((tool) => tool.name);
  for (const name of ['list_tabs', 'get_page_text', 'navigate', 'new_tab', 'close_tab', 'click', 'type_text', 'scroll', 'screenshot']) {
    assert.ok(names.includes(name), name);
  }
  for (const name of ['get_console_logs', 'get_network_log', 'inspect_element', 'query_dom',
    'get_accessibility_tree', 'evaluate_js', 'wait_for_selector', 'assert_text', 'fill_form',
    'get_performance', 'open_devtools', 'close_devtools', 'get_theme', 'get_color_palette', 'get_fonts']) {
    assert.ok(names.includes(name), name);
  }
  assert.equal(MAX_CLIENTS, 10);
  assert.equal(MIN_TOKEN_LENGTH, 16);
  for (const tool of TOOLS) {
    assert.equal(tool.inputSchema.additionalProperties, false, `${tool.name} must reject undeclared arguments`);
  }
  const newTab = TOOLS.find((tool) => tool.name === 'new_tab');
  assert.deepEqual(newTab.inputSchema.required ?? [], [], 'new_tab url is optional');
});

test('MCP server stays stopped until a long enough BYOK key is set', async () => {
  const service = createMcpService(deps);
  const initial = service.status();
  assert.equal(initial.running, false);
  assert.equal(initial.enabled, false);
  const noKey = service.apply({ mcpEnabled: true, mcpToken: 'short' });
  assert.equal(noKey.running, false);
  assert.equal(noKey.tokenSet, false);
  const disabled = service.apply({ mcpEnabled: false, mcpToken: 'a-very-long-byok-secret' });
  assert.equal(disabled.running, false);
  assert.equal(disabled.tokenSet, true);
  assert.deepEqual(disabled.clients, []);
  await service.dispose();
});

async function waitForRunning(service) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (service.status().running) return service.status();
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('MCP server did not start');
}

test('MCP HTTP lifecycle: auth, initialize gating, notifications, tools, session end', async (t) => {
  const service = createMcpService(deps);
  t.after(() => service.dispose());
  service.apply({ mcpEnabled: true, mcpToken: 'test-token-at-least-16-chars' });
  const { url } = await waitForRunning(service);
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/mcp$/);

  const auth = { Authorization: 'Bearer test-token-at-least-16-chars' };
  const post = (body, headers = {}) => request(url, { headers, body });
  const rpc = (method, params = {}) => ({ jsonrpc: '2.0', id: 1, method, params });

  // Bad or missing credentials never reach the protocol layer.
  assert.equal((await post(rpc('ping'))).status, 401);
  assert.equal((await post(rpc('ping'), { Authorization: 'Bearer wrong-token-at-least-16' })).status, 401);

  // Tools before initialize: refused with -32002 (MCP lifecycle rule).
  const tooEarly = (await post(rpc('tools/list'), auth)).json;
  assert.equal(tooEarly.error.code, -32002);

  // Initialize registers the session and reports this build's version.
  const initRes = await post(rpc('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'unit-test', version: '1.0' },
  }), auth);
  assert.equal(initRes.status, 200);
  const sessionId = initRes.headers['mcp-session-id'];
  assert.ok(sessionId, 'initialize must return an Mcp-Session-Id');
  assert.equal(initRes.json.result.serverInfo.name, 'gupta-browser');
  assert.equal(initRes.json.result.serverInfo.version, '9.9.9');
  assert.equal(service.status().clients.length, 1);
  assert.equal(service.status().clients[0].name, 'unit-test');

  const session = { ...auth, 'Mcp-Session-Id': sessionId };

  // Notifications are accepted with 202 and no body.
  const notif = await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, session);
  assert.equal(notif.status, 202);
  assert.equal(notif.text, '');

  // Batch/array JSON-RPC is an invalid request, not a crash.
  const bad = await request(url, { headers: session, body: JSON.stringify([rpc('tools/list')]) });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.error.code, -32600);

  // Unparseable bodies are a JSON-RPC parse error.
  const garbled = await request(url, { headers: session, body: '{nope' });
  assert.equal(garbled.status, 400);
  assert.equal(garbled.json.error.code, -32700);

  // tools/list and tools/call work on the initialized session.
  const list = (await post(rpc('tools/list'), session)).json;
  assert.ok(list.result.tools.some((tool) => tool.name === 'list_tabs'));

  const tabs = (await post(rpc('tools/call', { name: 'list_tabs', arguments: {} }), session)).json;
  assert.equal(tabs.result.content[0].text, '[]');

  // new_tab without a url opens a blank tab instead of erroring.
  const created = (await post(rpc('tools/call', { name: 'new_tab', arguments: {} }), session)).json;
  assert.deepEqual(JSON.parse(created.result.content[0].text), { tabId: 'tab-new', url: null });

  // navigate still requires a valid http(s) url.
  const noUrl = (await post(rpc('tools/call', { name: 'navigate', arguments: {} }), session)).json;
  assert.equal(noUrl.result.isError, true);
  const badUrl = (await post(rpc('tools/call', { name: 'navigate', arguments: { url: 'file:///etc/passwd' } }), session)).json;
  assert.equal(badUrl.result.isError, true);

  // Theme inspection tools: each builds a valid page script and answers
  // (the stub page returns null/empty samples, which must not error).
  const vm = require('node:vm');
  const themeCall = (name, args = {}) => post(rpc('tools/call', { name, arguments: args }), session);
  for (const name of ['get_theme', 'get_color_palette', 'get_fonts']) {
    const res = await themeCall(name);
    assert.equal(res.status, 200, name);
    assert.notEqual(res.json.result.isError, true, name);
    assert.doesNotThrow(() => new vm.Script(deps.lastScript), `${name} page script must parse`);
  }
  const palette = (await themeCall('get_color_palette', { limit: 5 })).json;
  assert.deepEqual(JSON.parse(palette.result.content[0].text), { foreground: [], background: [] });
  assert.ok(deps.lastScript.includes('collectUsedStyles'), 'palette samples computed styles');

  // inspect_element now carries theme context (in-scope CSS variables, path).
  await themeCall('inspect_element', { selector: 'h1' });
  assert.ok(deps.lastScript.includes('cssVariables'), 'inspect_element returns in-scope custom properties');
  assert.ok(deps.lastScript.includes('getPropertyValue'), 'inspect_element resolves variable values');
  assert.doesNotThrow(() => new vm.Script(deps.lastScript));

  // query_dom and the accessibility tree carry the richer fields too.
  await themeCall('query_dom', { selector: 'a' });
  assert.ok(deps.lastScript.includes('visible') && deps.lastScript.includes('href'), 'query_dom adds href/visibility');
  assert.doesNotThrow(() => new vm.Script(deps.lastScript));
  await themeCall('get_accessibility_tree');
  assert.ok(deps.lastScript.includes('level') && deps.lastScript.includes('checked'), 'a11y tree adds heading level / checked');
  assert.ok(deps.lastScript.includes('h1,h2'), 'a11y tree includes headings');
  assert.doesNotThrow(() => new vm.Script(deps.lastScript));

  // No GET stream is offered.
  const get = await request(url, { method: 'GET', headers: session });
  assert.equal(get.status, 405);

  // DELETE ends the session; later calls on it are refused again.
  const del = await request(url, { method: 'DELETE', headers: session });
  assert.equal(del.status, 204);
  const afterDelete = (await post(rpc('tools/list'), session)).json;
  assert.equal(afterDelete.error.code, -32002);
  assert.deepEqual(service.status().clients, []);

  // Disconnect-all also de-initializes: a fresh initialize is required.
  service.revokeClients();
  assert.deepEqual(service.status().clients, []);
});

test('rotating the token while running disconnects initialized sessions', async (t) => {
  const service = createMcpService(deps);
  t.after(() => service.dispose());
  service.apply({ mcpEnabled: true, mcpToken: 'first-token-at-least-16-chars' });
  const { url } = await waitForRunning(service);
  const post = (body, headers = {}) => request(url, { headers, body });
  const first = { Authorization: 'Bearer first-token-at-least-16-chars' };
  const initRes = await post(
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: 'rotate-test', version: '1' } } },
    first,
  );
  const sessionId = initRes.headers['mcp-session-id'];
  assert.ok(sessionId);
  assert.equal(service.status().clients.length, 1);

  service.apply({ mcpEnabled: true, mcpToken: 'second-token-at-least-16-chars' });
  assert.deepEqual(service.status().clients, [], 'token rotation drops connected clients');

  const oldAuth = await post({ jsonrpc: '2.0', id: 2, method: 'ping' }, { ...first, 'Mcp-Session-Id': sessionId });
  assert.equal(oldAuth.status, 401, 'old token stops working immediately');
  const newAuth = await post(
    { jsonrpc: '2.0', id: 3, method: 'ping' },
    { Authorization: 'Bearer second-token-at-least-16-chars', 'Mcp-Session-Id': sessionId },
  );
  assert.equal(newAuth.status, 200);
  const tools = (await post(
    { jsonrpc: '2.0', id: 4, method: 'tools/list' },
    { Authorization: 'Bearer second-token-at-least-16-chars', 'Mcp-Session-Id': sessionId },
  )).json;
  assert.equal(tools.error.code, -32002, 'old session must re-initialize');
});
