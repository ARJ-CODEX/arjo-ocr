'use strict';
const test = require('node:test');
const assert = require('node:assert');
const core = require('../src/core.js');
test('language and psm validation blocks argument injection', () => {
  assert.ok(core.validLang('eng'));
  assert.ok(core.validLang('eng+fas'));
  assert.ok(!core.validLang('eng; rm -rf /'));
  assert.ok(!core.validLang('--oem'));
  assert.ok(!core.validLang(''));
  assert.ok(core.validPsm(6)); assert.ok(!core.validPsm(99)); assert.ok(!core.validPsm('x'));
  assert.throws(() => core.buildArgs('a.png', 'eng --oem 1', 3, false));
  assert.deepStrictEqual(core.buildArgs('a.png', 'eng', 6, true),
    ['a.png', 'stdout', '-l', 'eng', '--psm', '6', 'tsv']);
});
test('parse --list-langs output', () => {
  const out = 'List of available languages in "/usr/share/tessdata/" (3):\neng\nfas\nosd\n';
  assert.deepStrictEqual(core.parseLangs(out), ['eng', 'fas', 'osd']);
});
test('parse TSV into lines with average confidence', () => {
  const head = 'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext';
  const rows = [
    '5\t1\t1\t1\t1\t1\t0\t0\t10\t10\t96\tHello',
    '5\t1\t1\t1\t1\t2\t0\t0\t10\t10\t84\tworld',
    '5\t1\t1\t1\t2\t1\t0\t0\t10\t10\t-1\t',
    '5\t1\t1\t1\t2\t2\t0\t0\t10\t10\t70\tAgain',
  ];
  const r = core.parseTsv([head, ...rows].join('\n'));
  assert.strictEqual(r.text, 'Hello world\nAgain');
  assert.strictEqual(r.words, 3);
  assert.strictEqual(r.avgConfidence, 83);
  assert.deepStrictEqual(core.parseTsv('junk'), { text: '', words: 0, avgConfidence: null });
});
test('preprocess clamp and pixel math', () => {
  assert.deepStrictEqual(core.clampPreprocess({ threshold: 999, upscale: 7 }),
    { grayscale: true, thresholdOn: false, threshold: 255, invert: false, upscale: 2 });
  assert.strictEqual(core.luminance(255, 255, 255), 255);
  assert.deepStrictEqual(core.applyPixel(200, 200, 200, { thresholdOn: true, threshold: 160 }),
    [255, 255, 255]);
  assert.deepStrictEqual(core.applyPixel(200, 200, 200,
    { thresholdOn: true, threshold: 160, invert: true }), [0, 0, 0]);
  assert.deepStrictEqual(core.applyPixel(10, 20, 30, { grayscale: false }), [10, 20, 30]);
});
test('text stats', () => {
  assert.deepStrictEqual(core.textStats('one two\nthree\n'),
    { chars: 14, words: 3, lines: 2 });
  assert.deepStrictEqual(core.textStats(''), { chars: 0, words: 0, lines: 0 });
});
