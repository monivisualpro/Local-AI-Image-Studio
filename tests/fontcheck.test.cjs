'use strict';
const assert = require('assert');
const { sniffFont } = require('../electron/fontCheck.cjs');
const b = (s, n = 16) => Buffer.concat([Buffer.from(s, 'latin1'), Buffer.alloc(n)]);
assert.strictEqual(sniffFont(b('wOF2')), 'woff2');
assert.strictEqual(sniffFont(b('wOFF')), 'woff');
assert.strictEqual(sniffFont(b('OTTO')), 'otf');
assert.strictEqual(sniffFont(Buffer.from([0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])), 'ttf');
assert.strictEqual(sniffFont(b('<htm')), null);   // a web page renamed to .ttf
assert.strictEqual(sniffFont(Buffer.alloc(4)), null);
console.log('All font check tests passed');
