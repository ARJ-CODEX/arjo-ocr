'use strict';
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OcrCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const PSM_MODES = [
    { value: 3, label: 'Automatic (default)' },
    { value: 6, label: 'Uniform block of text' },
    { value: 4, label: 'Columns of text' },
    { value: 11, label: 'Sparse text (find everything)' },
    { value: 7, label: 'Single text line' },
    { value: 8, label: 'Single word' },
    { value: 13, label: 'Raw line' },
  ];
  function validLang(lang) {
    return typeof lang === 'string' && lang.length <= 120 &&
      lang.split('+').length <= 20 &&
      /^[a-z][a-z0-9_]{1,14}(\+[a-z][a-z0-9_]{1,14})*$/.test(lang);
  }
  function validPsm(psm) {
    const n = Number(psm);
    return Number.isInteger(n) && n >= 0 && n <= 13;
  }
  function buildArgs(imagePath, lang, psm, tsv) {
    if (!validLang(lang)) throw new Error('Invalid language code.');
    if (!validPsm(psm)) throw new Error('Invalid page segmentation mode.');
    const args = [String(imagePath), 'stdout', '-l', lang, '--psm', String(Number(psm))];
    if (tsv) args.push('tsv');
    return args;
  }
  function parseLangs(output) {
    return String(output || '').split('\n').map((l) => l.trim())
      .filter((l) => /^[a-z][a-z0-9_]{1,14}$/.test(l));
  }
  function parseTsv(tsv) {
    const lines = String(tsv || '').split('\n');
    if (!lines.length) return { text: '', words: 0, avgConfidence: null };
    const head = lines[0].split('\t');
    const ci = head.indexOf('conf'), ti = head.indexOf('text');
    const li = head.indexOf('line_num'), bi = head.indexOf('block_num'), pi = head.indexOf('par_num');
    const pg = head.indexOf('page_num');
    if (ci < 0 || ti < 0) return { text: '', words: 0, avgConfidence: null };
    let confSum = 0, words = 0;
    const lineMap = new Map();
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split('\t');
      const text = (cols[ti] || '').trim();
      const conf = Number(cols[ci]);
      if (!text || !Number.isFinite(conf) || conf < 0) continue;
      words++; confSum += Math.min(100, conf);
      const key = [cols[pg], cols[bi], cols[pi], cols[li]].join('/');
      if (!lineMap.has(key)) lineMap.set(key, []);
      lineMap.get(key).push(text);
    }
    return { text: Array.from(lineMap.values()).map((w) => w.join(' ')).join('\n'),
             words, avgConfidence: words ? Math.round(confSum / words) : null };
  }
  function textStats(text) {
    const t = String(text || '');
    return { chars: t.length,
             words: t.trim() ? t.trim().split(/\s+/).length : 0,
             lines: t ? t.split('\n').filter((l) => l.trim()).length : 0 };
  }
  function clampPreprocess(s) {
    s = s || {};
    const num = (v, lo, hi, d) => {
      const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
    };
    return {
      grayscale: s.grayscale !== false,
      thresholdOn: !!s.thresholdOn,
      threshold: Math.round(num(s.threshold, 0, 255, 160)),
      invert: !!s.invert,
      upscale: [1, 2, 3].includes(Number(s.upscale)) ? Number(s.upscale) : 2,
    };
  }
  function luminance(r, g, b) { return Math.round(0.299 * r + 0.587 * g + 0.114 * b); }
  function applyPixel(r, g, b, settings) {
    const s = clampPreprocess(settings);
    if (!s.grayscale && !s.thresholdOn)
      return s.invert ? [255 - r, 255 - g, 255 - b] : [r, g, b];
    let v = luminance(r, g, b);
    if (s.thresholdOn) v = v >= s.threshold ? 255 : 0;
    if (s.invert) v = 255 - v;
    return [v, v, v];
  }
  // Bulk version: settings are clamped once, not per pixel (a 6000x6000
  // canvas would otherwise re-parse settings 36 million times).
  function applyToPixels(px, settings) {
    const s = clampPreprocess(settings);
    for (let i = 0; i < px.length; i += 4) {
      const out = applyPixel(px[i], px[i + 1], px[i + 2], s);
      px[i] = out[0]; px[i + 1] = out[1]; px[i + 2] = out[2]; px[i + 3] = 255;
    }
    return px;
  }
  const INSTALL_HINT = 'sudo apt install tesseract-ocr';
  return { PSM_MODES, validLang, validPsm, buildArgs, parseLangs, parseTsv,
           textStats, clampPreprocess, luminance, applyPixel, applyToPixels, INSTALL_HINT };
});
