'use strict';
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
let toastTimer = null;
function toast(msg) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3600);
}
function confirmDialog(title, message, confirmLabel) {
  return new Promise((resolve) => {
    const back = document.createElement('div'); back.className = 'modal-back';
    back.innerHTML = '<div class="modal" role="dialog" aria-modal="true"><h3></h3><p></p>' +
      '<div class="row"><button class="btn btn-ghost" data-a="cancel">Cancel</button>' +
      '<button class="btn" data-a="ok"></button></div></div>';
    back.querySelector('h3').textContent = title;
    back.querySelector('p').textContent = message;
    back.querySelector('[data-a="ok"]').textContent = confirmLabel || 'Confirm';
    const done = (v) => { back.remove(); document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') done(false); };
    document.addEventListener('keydown', onKey);
    back.addEventListener('click', (e) => {
      if (e.target === back) done(false);
      const a = e.target.getAttribute && e.target.getAttribute('data-a');
      if (a === 'ok') done(true); if (a === 'cancel') done(false);
    });
    document.body.appendChild(back);
    back.querySelector('[data-a="cancel"]').focus();
  });
}

function promptDialog(title, label, initial) {
  return new Promise((resolve) => {
    const back = document.createElement('div'); back.className = 'modal-back';
    back.innerHTML = '<div class="modal" role="dialog" aria-modal="true"><h3></h3>' +
      '<label><span></span><input></label>' +
      '<div class="row"><button class="btn btn-ghost" data-a="cancel">Cancel</button>' +
      '<button class="btn" data-a="ok">OK</button></div></div>';
    back.querySelector('h3').textContent = title;
    back.querySelector('label span').textContent = label;
    const input = back.querySelector('input');
    input.value = initial || '';
    const done = (v) => { back.remove(); document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') done(null); if (e.key === 'Enter') done(input.value); };
    document.addEventListener('keydown', onKey);
    back.addEventListener('click', (e) => {
      if (e.target === back) done(null);
      const a = e.target.getAttribute && e.target.getAttribute('data-a');
      if (a === 'ok') done(input.value); if (a === 'cancel') done(null);
    });
    document.body.appendChild(back);
    input.focus(); input.select();
  });
}
function showView(name) {
  $$('.view').forEach((v) => v.classList.toggle('is-active', v.id === 'view-' + name));
  $$('.nav-item').forEach((n) => n.classList.toggle('is-active', n.dataset.view === name));
  closeDrawer();
  $('#main').scrollTop = 0;
}
function closeDrawer() {
  $('#drawer').classList.remove('is-open'); $('#backdrop').hidden = true;
  $('#menuBtn').setAttribute('aria-expanded', 'false');
}
document.addEventListener('DOMContentLoaded', () => {
  $('#menuBtn').addEventListener('click', () => {
    const open = $('#drawer').classList.toggle('is-open');
    $('#backdrop').hidden = !open;
    $('#menuBtn').setAttribute('aria-expanded', String(open));
  });
  $('#drawerClose').addEventListener('click', closeDrawer);
  $('#backdrop').addEventListener('click', closeDrawer);
  $$('.nav-item').forEach((n) => n.addEventListener('click', () => showView(n.dataset.view)));
  $$('.arj-links a').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault(); window.appApi.openExternal(a.href);
  }));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
  if (typeof initApp === 'function') initApp();
});


const Core = window.OcrCore;
let engine = { available: false, version: null, langs: [] };
let imageBitmap = null;
let imageName = 'image';
let busy = false;
const history = [];
let lastResult = '';
function preprocessSettings() {
  return Core.clampPreprocess({
    grayscale: $('#grayscale').checked, thresholdOn: $('#thresholdOn').checked,
    threshold: $('#threshold').value, invert: $('#invert').checked,
    upscale: $('#upscale').value,
  });
}
function renderPreprocessed() {
  if (!imageBitmap) return null;
  const s = preprocessSettings();
  const scale = Math.min(s.upscale, 6000 / Math.max(imageBitmap.width, imageBitmap.height) || 1);
  const w = Math.max(1, Math.round(imageBitmap.width * scale));
  const h = Math.max(1, Math.round(imageBitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(imageBitmap, 0, 0, w, h);
  if (s.grayscale || s.thresholdOn || s.invert) {
    const data = ctx.getImageData(0, 0, w, h);
    Core.applyToPixels(data.data, s);
    ctx.putImageData(data, 0, 0);
  }
  $('#prePreview').src = canvas.toDataURL('image/png');
  $('#imageInfo').textContent = imageName + ' · ' + imageBitmap.width + '×' + imageBitmap.height +
    ' → OCR input ' + w + '×' + h;
  return canvas;
}
async function loadFile(file) {
  if (!file) return;
  if (!/^image\//.test(file.type || '')) { toast('That is not an image file.'); return; }
  if (file.size > 40 * 1024 * 1024) { toast('Image is larger than 40 MB.'); return; }
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    if (bmp.width > 16000 || bmp.height > 16000 || bmp.width * bmp.height > 80 * 1000 * 1000) {
      bmp.close(); toast('Image dimensions are too large (80 megapixels max).'); return;
    }
    if (imageBitmap) imageBitmap.close();
    imageBitmap = bmp;
    imageName = file.name || 'pasted-image';
    const url = URL.createObjectURL(file);
    const img = $('#origPreview');
    if (img.dataset.url) URL.revokeObjectURL(img.dataset.url);
    img.dataset.url = url; img.src = url;
    $('#previewPanel').hidden = false;
    renderPreprocessed();
    updateRunBtn();
  } catch (_) { toast('Could not decode that image.'); }
}
function updateRunBtn() {
  $('#runBtn').disabled = busy || !engine.available || !imageBitmap;
}
async function checkEngine() {
  engine = await window.appApi.ocrStatus();
  const banner = $('#engineBanner');
  if (engine.available) {
    banner.className = 'banner ok';
    banner.textContent = 'Tesseract ' + (engine.version || '') + ' found · languages: ' +
      (engine.langs.join(', ') || 'eng') + '. Recognition is fully local.';
    const sel = $('#lang');
    const langs = engine.langs.length ? engine.langs : ['eng'];
    sel.innerHTML = langs.map((l) => '<option value="' + esc(l) + '">' + esc(l) + '</option>').join('') +
      (langs.length > 1 ? '<option value="' + esc(langs.join('+')) + '">all installed (' +
        esc(langs.join('+')) + ')</option>' : '');
    if (langs.includes('eng')) sel.value = 'eng';
  } else {
    banner.className = 'banner warn';
    banner.innerHTML = '<strong>Tesseract OCR engine not found on this system.</strong> ' +
      'ARJO OCR does not bundle a fake recognizer — install the real engine with ' +
      '<code>' + esc(Core.INSTALL_HINT) + '</code> (plus language packs such as ' +
      '<code>tesseract-ocr-fas</code>), then restart the app. ' +
      'Image loading and preprocessing below still work.';
  }
  updateRunBtn();
}
function renderHistory() {
  $('#history').innerHTML = history.length ? history.map((h, i) =>
    '<div class="card"><div class="row"><span class="grow">' + esc(h.name) +
    ' <span class="muted small">' + esc(h.when) + ' · ' + esc(h.lang) + ' · ' + h.chars +
    ' chars' + (h.confidence != null ? ' · confidence ' + h.confidence + '%' : '') +
    '</span></span><button class="btn btn-ghost" data-hist="' + i + '">Restore</button></div></div>'
  ).join('') : '<p class="muted">No recognitions yet this session.</p>';
  $$('#history [data-hist]').forEach((b) => b.addEventListener('click', async () => {
    if ($('#result').value && $('#result').value !== lastResult &&
        !await confirmDialog('Replace edited result?',
          'The result text was edited. Restoring from history will replace it.', 'Replace')) return;
    $('#result').value = history[Number(b.dataset.hist)].text;
    lastResult = $('#result').value; updateStats();
  }));
}
function updateStats() {
  const s = Core.textStats($('#result').value);
  $('#resultStats').textContent = s.chars + ' chars · ' + s.words + ' words · ' + s.lines + ' lines';
}
async function runOcr() {
  if (busy || !imageBitmap) return;
  if (!engine.available) { toast('Tesseract is not installed — see the notice at the top.'); return; }
  if ($('#result').value && $('#result').value !== lastResult &&
      !await confirmDialog('Replace edited result?',
        'The result text was edited. Running OCR again will replace it.', 'Run OCR')) return;
  const canvas = renderPreprocessed();
  if (!canvas) return;
  busy = true; updateRunBtn();
  $('#runStatus').textContent = 'Recognizing…';
  try {
    const base64 = canvas.toDataURL('image/png').split(',')[1];
    const r = await window.appApi.ocrRun({
      base64, lang: $('#lang').value, psm: Number($('#psm').value),
      tsv: $('#wantConfidence').checked,
    });
    if (!r.ok) { $('#runStatus').textContent = ''; toast(r.error || 'OCR failed.'); return; }
    $('#result').value = r.text; lastResult = r.text;
    updateStats();
    $('#runStatus').textContent = 'Done in ' + (r.ms / 1000).toFixed(1) + ' s' +
      (r.avgConfidence != null ? ' · average confidence ' + r.avgConfidence + '%' : '') +
      (r.text.trim() ? '' : ' · no text found — try threshold/invert or another layout mode.');
    history.unshift({ name: imageName, when: new Date().toLocaleTimeString(),
      lang: $('#lang').value, chars: r.text.length, confidence: r.avgConfidence, text: r.text });
    if (history.length > 20) history.pop();
    renderHistory();
  } finally { busy = false; updateRunBtn(); }
}
function initApp() {
  $('#psm').innerHTML = Core.PSM_MODES.map((m) =>
    '<option value="' + m.value + '">' + esc(m.label) + '</option>').join('');
  const drop = $('#drop'), input = $('#fileInput');
  $('#pickBtn').addEventListener('click', () => input.click());
  input.addEventListener('change', () => { loadFile(input.files[0]); input.value = ''; });
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => {
    e.preventDefault(); drop.classList.add('over');
  }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => {
    e.preventDefault(); drop.classList.remove('over');
  }));
  drop.addEventListener('drop', (e) => loadFile(e.dataTransfer.files[0]));
  document.addEventListener('paste', (e) => {
    const f = Array.from(e.clipboardData ? e.clipboardData.files : [])[0];
    if (f) loadFile(f);
  });
  ['grayscale', 'thresholdOn', 'threshold', 'invert', 'upscale'].forEach((id) =>
    $('#' + id).addEventListener('input', () => {
      $('#thresholdVal').textContent = $('#threshold').value;
      renderPreprocessed();
    }));
  $('#runBtn').addEventListener('click', runOcr);
  $('#copyBtn').addEventListener('click', async () => {
    if (!$('#result').value) { toast('Nothing to copy yet.'); return; }
    const r = await window.appApi.copy($('#result').value);
    toast(r.ok ? 'Text copied.' : (r.error || 'Copy failed.'));
  });
  $('#saveBtn').addEventListener('click', async () => {
    if (!$('#result').value) { toast('Nothing to save yet.'); return; }
    const r = await window.appApi.saveText({
      name: imageName.replace(/\.[^.]+$/, '') + '.txt', text: $('#result').value });
    if (r.canceled) toast('Save canceled.');
    else if (!r.ok) toast(r.error);
    else toast('Saved to ' + r.path);
  });
  $('#result').addEventListener('input', updateStats);
  checkEngine();
}
