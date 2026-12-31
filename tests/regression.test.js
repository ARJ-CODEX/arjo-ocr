'use strict';
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const core = require('../src/core.js');
const root = path.join(__dirname, '..'); const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
test('invert without grayscale actually inverts', () => {
  assert.deepStrictEqual(core.applyPixel(10, 100, 200,
    { grayscale: false, thresholdOn: false, invert: true }), [245, 155, 55]);
  assert.deepStrictEqual(core.applyPixel(10, 100, 200,
    { grayscale: false, thresholdOn: false, invert: false }), [10, 100, 200]);
});
test('tsv confidence clamped, pages not merged', () => {
  const head = 'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext';
  const row = (pg, conf, w) => ['5', pg, '1', '1', '1', '1', '0', '0', '1', '1', conf, w].join('\t');
  const p = core.parseTsv([head, row(1, 150, 'hello'), row(2, 90, 'world')].join('\n'));
  assert.strictEqual(p.text, 'hello\nworld'); assert.ok(p.avgConfidence <= 100);
});
test('bulk pixels + lang caps', () => {
  const px = new Uint8ClampedArray([0, 0, 0, 128, 255, 255, 255, 128]);
  core.applyToPixels(px, { grayscale: true, invert: true });
  assert.deepStrictEqual(Array.from(px), [255, 255, 255, 255, 0, 0, 0, 255]);
  assert.ok(!core.validLang(Array(30).fill('eng').join('+')));
  assert.ok(core.validLang('eng+fas'));
});
test('packaging/license/nav/no unused open IPC', () => {
  assert.strictEqual(JSON.parse(read('package.json')).build.afterPack, 'scripts/after-pack.js');
  assert.ok(!/Pro license/.test(read('LICENSE')));
  assert.match(read('main.js'), /url !== INDEX_URL/);
  assert.ok(!/app:open-text/.test(read('main.js')));
});
