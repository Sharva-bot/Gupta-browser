const assert = require('node:assert/strict');
const test = require('node:test');
const {
  MAX_PDF_BYTES,
  MAX_DOCUMENTS,
  validatePdf,
  register,
  read,
} = require('../../src/main/pdf-documents');

const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n');

test('validatePdf accepts a real PDF header and bounds', () => {
  assert.deepEqual(validatePdf({ name: 'report.pdf', data: pdf }), { ok: true });
  assert.deepEqual(validatePdf({ name: 'report.PDF', data: pdf }), { ok: true });
  assert.deepEqual(validatePdf({ name: 'report.pdf', data: Buffer.concat([Buffer.from('\ufeff  '), pdf]) }), { ok: true });
});

test('validatePdf rejects names, empty files, oversized files and non-PDF bytes', () => {
  assert.equal(validatePdf({ name: 'report.txt', data: pdf }).error, 'not-pdf');
  assert.equal(validatePdf({ name: 'report.pdf', data: Buffer.alloc(0) }).error, 'empty');
  assert.equal(validatePdf({ name: 'report.pdf', data: Buffer.alloc(MAX_PDF_BYTES + 1) }).error, 'too-large');
  assert.equal(validatePdf({ name: 'report.pdf', data: Buffer.from('hello') }).error, 'not-pdf');
  assert.equal(validatePdf({ name: 'report.pdf', data: 'not bytes' }).error, 'invalid');
});

test('register mints an opaque id and read returns the bounded document', () => {
  const saved = register({ name: 'C:\\secret\\report.pdf', data: pdf });
  assert.equal(saved.ok, true);
  assert.match(saved.id, /^[\w-]{36}$/);
  const loaded = read(saved.id);
  assert.equal(loaded.name, 'report.pdf');
  assert.deepEqual(loaded.data, pdf);
  assert.equal(read('unknown'), null);
  assert.equal(read('../etc/passwd'), null);
});

test('the in-memory registry evicts the least recently used document', () => {
  const ids = [];
  for (let i = 0; i < MAX_DOCUMENTS; i += 1) {
    ids.push(register({ name: `doc-${i}.pdf`, data: pdf }).id);
  }
  read(ids[0]);
  register({ name: 'new.pdf', data: pdf });
  assert.ok(read(ids[0]));
  assert.equal(read(ids[1]), null);
});
