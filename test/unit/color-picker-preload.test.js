const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const preloadPath = path.join(__dirname, '../../src/main/color-picker-preload.js');
const preloadSource = fs.readFileSync(preloadPath, 'utf8');

function runPreload(protocol) {
  const inserted = [];
  const executed = [];
  const webFrame = {
    insertCSS(css, options) {
      inserted.push({ css, options });
      return 'inserted-style-key';
    },
    executeJavaScript(code, userGesture) {
      executed.push({ code, userGesture });
      return Promise.resolve();
    },
  };

  vm.runInNewContext(preloadSource, {
    require(moduleName) {
      assert.equal(moduleName, 'electron');
      return { webFrame };
    },
    window: { location: { protocol } },
  }, { filename: preloadPath });

  return { inserted, executed };
}

test('web pages receive themed native controls and the Gupta color picker', () => {
  for (const protocol of ['http:', 'https:']) {
    const { inserted, executed } = runPreload(protocol);
    assert.equal(inserted.length, 1);
    assert.equal(inserted[0].options.cssOrigin, 'user');
    assert.match(inserted[0].css, /input\[type="color"\]/);
    assert.match(inserted[0].css, /accent-color:/);
    assert.match(inserted[0].css, /\.gupta-cp-panel/);

    assert.equal(executed.length, 1);
    assert.equal(executed[0].userGesture, true);
    assert.match(executed[0].code, /__guptaColorPickerInstalled/);
    assert.match(executed[0].code, /showPicker/);
    assert.match(executed[0].code, /gupta-cp-host/);
    assert.match(executed[0].code, /EyeDropper/);
  }
});

test('the chrome and internal pages keep their own pickers', () => {
  for (const protocol of ['file:', 'gupta-chrome:', 'gupta:', 'chrome-extension:', 'devtools:']) {
    const { inserted, executed } = runPreload(protocol);
    assert.equal(inserted.length, 0);
    assert.equal(executed.length, 0);
  }
});
