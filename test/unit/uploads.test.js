'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  uploadRecord,
  fileType,
  siteFromUrl,
  hourBucket,
  UPLOAD_METHODS,
} = require('../../src/main/uploads');

test('uploadRecord captures file uploads without storing full paths', () => {
  const record = uploadRecord({
    id: 42,
    method: 'POST',
    url: 'https://upload.example.com/api?token=secret',
    timestamp: 1000,
    uploadData: [{ file: 'C:\\Users\\me\\Pictures\\holiday.png', bytes: Buffer.alloc(0) }],
  }, 'personal');
  assert.equal(record.filename, 'holiday.png');
  assert.equal(record.fileType, 'Image');
  assert.equal(record.site, 'upload.example.com');
  assert.equal(record.profileId, 'personal');
  assert.equal(record.state, 'started');
  assert.ok(!JSON.stringify(record).includes('C:\\\\Users'));
});

test('uploadRecord ignores GET requests and non-file bodies', () => {
  assert.equal(uploadRecord({ id: 1, method: 'GET', url: 'https://a.test', uploadData: [] }), null);
  assert.equal(uploadRecord({ id: 2, method: 'POST', url: 'https://a.test', uploadData: [{ bytes: Buffer.from('x') }] })?.filename, 'form-data.bin');
});

test('fileType, siteFromUrl and hourBucket are bounded', () => {
  assert.equal(fileType('report.PDF'), 'PDF');
  assert.equal(fileType('notes.unknownext'), 'Other');
  assert.equal(siteFromUrl('https://www.example.com/path'), 'example.com');
  assert.equal(siteFromUrl('bad'), 'unknown');
  assert.match(hourBucket(Date.UTC(2026, 0, 1, 23)), /^\d\d:00$/);
  assert.ok(UPLOAD_METHODS.has('PUT'));
});
