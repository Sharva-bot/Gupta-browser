const assert = require('node:assert/strict');
const test = require('node:test');
const {
  MAX_IMAGE_BYTES,
  MAX_IMAGES,
  sniff,
  validateImage,
  register,
  read,
} = require('../../src/main/image-documents');

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);

test('sniff identifies the bundled image formats', () => {
  assert.equal(sniff(png).mime, 'image/png');
  assert.equal(sniff(Buffer.from([0xff, 0xd8, 0xff, 0xe0])).mime, 'image/jpeg');
  assert.equal(sniff(Buffer.from('GIF89a')).mime, 'image/gif');
  assert.equal(sniff(Buffer.from('RIFF0000WEBP')).mime, 'image/webp');
  assert.equal(sniff(Buffer.from('BM0000')).mime, 'image/bmp');
  assert.equal(sniff(Buffer.from('no image')), null);
});

test('validateImage rejects unsupported names, bytes, sizes and empty files', () => {
  assert.deepEqual(validateImage({ name: 'photo.png', data: png }), { ok: true, mime: 'image/png' });
  assert.equal(validateImage({ name: 'photo.txt', data: png }).error, 'unsupported');
  assert.equal(validateImage({ name: 'photo.png', data: Buffer.from('nope') }).error, 'unsupported');
  assert.equal(validateImage({ name: 'photo.png', data: Buffer.alloc(0) }).error, 'empty');
  assert.equal(validateImage({ name: 'photo.png', data: 'bytes' }).error, 'invalid');
  assert.equal(validateImage({ name: 'photo.png', data: Buffer.alloc(MAX_IMAGE_BYTES + 1) }).error, 'too-large');
});

test('register keeps paths out of renderer-visible records and evicts the oldest', () => {
  const saved = register({ name: 'C:\\photos\\cat.png', data: png });
  assert.equal(saved.ok, true);
  assert.match(saved.id, /^[\w-]{36}$/);
  const loaded = read(saved.id);
  assert.equal(loaded.name, 'cat.png');
  assert.equal(loaded.mime, 'image/png');
  assert.deepEqual(loaded.data, png);
  assert.equal(read('../secret.png'), null);

  const ids = [];
  for (let i = 0; i < MAX_IMAGES; i += 1) ids.push(register({ name: `img-${i}.png`, data: png }).id);
  read(ids[0]);
  register({ name: 'new.png', data: png });
  assert.ok(read(ids[0]));
  assert.equal(read(ids[1]), null);
});
