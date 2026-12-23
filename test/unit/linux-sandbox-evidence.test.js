const test = require('node:test');
const assert = require('node:assert/strict');
const { parseGuptaProcess } = require('../../scripts/linux-sandbox-evidence');
test('native process collection matches executable names and excludes the harness and its wrappers', () => {
  for (const command of ['/usr/bin/node scripts/verify.mjs /tmp/squashfs-root/gupta', '/usr/bin/dbus-run-session node verify.mjs /tmp/squashfs-root/gupta', '/bin/bash /tmp/gupta', '/tmp/gupta-helper']) {
    assert.equal(parseGuptaProcess(`123 100 ${command}`), null);
  }
  assert.deepEqual(parseGuptaProcess('123 100 /tmp/.mount_Guptaabc/gupta --user-data-dir=/tmp/profile'), { pid: 123, type: 'browser' });
  assert.deepEqual(parseGuptaProcess('124 123 /tmp/squashfs-root/gupta --type=renderer --no-sandbox'), { pid: 124, type: 'renderer' });
});
