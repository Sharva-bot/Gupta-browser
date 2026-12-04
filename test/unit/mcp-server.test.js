const test = require('node:test');
const assert = require('node:assert/strict');
const { createMcpService, MAX_CLIENTS, TOOLS } = require('../../src/main/mcp-server');

const deps = {
  listTabs: () => [],
  activeTabId: () => null,
  getTab: () => null,
  activateTab: () => false,
  createTab: () => null,
  closeTab: () => false,
  navigateTab: () => null,
  runInTab: async () => null,
  captureTab: async () => null,
};

test('MCP tool surface covers browsing and full-control actions', () => {
  const names = TOOLS.map((tool) => tool.name);
  for (const name of ['list_tabs', 'get_page_text', 'navigate', 'new_tab', 'close_tab', 'click', 'type_text', 'scroll', 'screenshot']) {
    assert.ok(names.includes(name), name);
  }
  for (const name of ['get_console_logs', 'get_network_log', 'inspect_element', 'query_dom',
    'get_accessibility_tree', 'evaluate_js', 'wait_for_selector', 'assert_text', 'fill_form',
    'get_performance', 'open_devtools', 'close_devtools']) {
    assert.ok(names.includes(name), name);
  }
  assert.equal(MAX_CLIENTS, 10);
});

test('MCP server stays stopped until a long enough BYOK key is set', () => {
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
  service.dispose();
});
