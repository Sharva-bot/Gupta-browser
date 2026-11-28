'use strict';
// QR encoding for gupta://qr/ (main process only). The third-party encoder
// never runs in a renderer: main turns a URL into a boolean module matrix and
// the QR page draws it as SVG. The payload is bounded so a huge address cannot
// stall the sheet or inflate the matrix past a scannable size.

const qrcode = require('qrcode-generator');

// Comfortably below QR version 40 / ECC M's byte capacity. Addresses are far
// shorter in practice; this is a denial-of-service bound, not a product limit.
const MAX_TEXT_LENGTH = 2048;

/**
 * Encode text as a QR module matrix.
 * @param {unknown} text raw payload (a page URL).
 * @returns {{size: number, version: number, modules: boolean[][]} | null}
 *   null for empty/oversized/non-string input or when the encoder rejects it.
 */
function encode(text) {
  if (typeof text !== 'string') return null;
  const value = text.trim();
  if (!value || value.length > MAX_TEXT_LENGTH) return null;
  try {
    // Type 0 = pick the smallest version that fits; ECC M balances size and
    // resilience for a phone camera at screen distance.
    const qr = qrcode(0, 'M');
    qr.addData(value);
    qr.make();
    const size = qr.getModuleCount();
    const modules = [];
    for (let row = 0; row < size; row += 1) {
      const line = [];
      for (let col = 0; col < size; col += 1) line.push(qr.isDark(row, col));
      modules.push(line);
    }
    return { size, version: (size - 17) / 4, modules };
  } catch {
    return null;
  }
}

module.exports = { MAX_TEXT_LENGTH, encode };
