'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, Menu } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const core = require('./src/core.js');
const SMOKE = process.env.ARJO_OCR_SMOKE === '1';
const ALLOWED_EXTERNAL = new Set([
  'https://github.com/ARJ-CODEX',
  'https://arj-apps.pages.dev', 'https://arj-apps.pages.dev/',
  'https://arj-donate.pages.dev', 'https://arj-donate.pages.dev/',
]);
let win = null;
const INDEX_URL = require('url').pathToFileURL(path.join(__dirname, 'src', 'index.html')).href;
function fromMainWindow(e) { return win && !win.isDestroyed() && e.sender === win.webContents; }
function atomicWrite(file, data, mode) {
  // Follow a symlinked destination (e.g. dotfiles-managed config) instead of
  // replacing the link itself with a regular file.
  try { if (fs.lstatSync(file).isSymbolicLink()) file = fs.realpathSync(file); } catch (_) {}
  const tmp = file + '.tmp-' + crypto.randomBytes(6).toString('hex');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(tmp, data, mode ? { mode } : undefined);
    fs.renameSync(tmp, file);
  } catch (err) { try { fs.unlinkSync(tmp); } catch (_) {} throw err; }
  if (mode) { try { fs.chmodSync(file, mode); } catch (_) {} }
}
function safeBaseName(name) {
  const base = path.basename(String(name || 'output'));
  return base.replace(/[\\/:*?"<>|\0-\x1f]/g, '_').slice(0, 180) || 'output';
}
function createWindow() {
  win = new BrowserWindow({
    width: 1120, height: 760, minWidth: 460, minHeight: 520,
    title: 'ARJO OCR', backgroundColor: '#14100d',
    icon: path.join(__dirname, 'assets', 'icon-256.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  Menu.setApplicationMenu(null);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (ALLOWED_EXTERNAL.has(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== INDEX_URL) { e.preventDefault(); if (ALLOWED_EXTERNAL.has(url)) shell.openExternal(url); }
  });
  win.webContents.session.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.on('closed', () => { win = null; });
}
function registerIpc() {
  ipcMain.handle('app:open-external', (e, url) => {
    if (!fromMainWindow(e)) return { ok: false, error: 'Rejected.' };
    if (ALLOWED_EXTERNAL.has(url)) { shell.openExternal(url); return { ok: true }; }
    return { ok: false, error: 'Link not allowed.' };
  });
  ipcMain.handle('app:copy', (e, text) => {
    if (!fromMainWindow(e)) return { ok: false, error: 'Rejected.' };
    const s = String(text == null ? '' : text);
    if (s.length > 10000000) return { ok: false, error: 'Text is too large to copy.' };
    clipboard.writeText(s);
    return { ok: true };
  });
  ipcMain.handle('app:save-text', async (e, payload) => {
    if (!fromMainWindow(e)) return { ok: false, error: 'Rejected.' };
    const p = payload || {};
    const r = await dialog.showSaveDialog(win, { defaultPath: safeBaseName(p.name || 'output.txt') });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    const text = String(p.text == null ? '' : p.text);
    if (text.length > 20 * 1024 * 1024) return { ok: false, error: 'Text is larger than 20 MB.' };
    try { atomicWrite(r.filePath, text); return { ok: true, path: r.filePath }; }
    catch (err) { return { ok: false, error: 'Save failed: ' + err.message }; }
  });

  let statusCache = null;
  function execText(cmd, args, timeout) {
    return new Promise((resolve) => {
      execFile(cmd, args, { timeout: timeout || 15000, maxBuffer: 32 * 1024 * 1024 },
        (err, stdout, stderr) => resolve({ err, stdout: String(stdout || ''), stderr: String(stderr || '') }));
    });
  }
  ipcMain.handle('ocr:status', async (e) => {
    if (!fromMainWindow(e)) return { available: false };
    if (statusCache) return statusCache;
    const v = await execText('tesseract', ['--version']);
    if (v.err) {
      statusCache = { available: false, version: null, langs: [] };
      return statusCache;
    }
    const first = (v.stdout + v.stderr).split('\n')[0] || '';
    const m = first.match(/tesseract\s+v?([\d.]+)/i);
    const l = await execText('tesseract', ['--list-langs']);
    statusCache = { available: true, version: m ? m[1] : first.trim(),
                    langs: core.parseLangs(l.stdout + '\n' + l.stderr) };
    return statusCache;
  });
  ipcMain.handle('ocr:run', async (e, payload) => {
    if (!fromMainWindow(e)) return { ok: false, error: 'Rejected.' };
    const p = payload || {};
    if (typeof p.base64 !== 'string' || !p.base64 || p.base64.length > 60 * 1024 * 1024 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(p.base64))
      return { ok: false, error: 'Image is missing or too large.' };
    let args;
    const dir = path.join(app.getPath('userData'), 'ocr-tmp');
    const file = path.join(dir, 'input-' + crypto.randomBytes(6).toString('hex') + '.png');
    try {
      args = core.buildArgs(file, p.lang, p.psm, !!p.tsv);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, Buffer.from(p.base64, 'base64'), { mode: 0o600 });
      const started = Date.now();
      const r = await execText('tesseract', args, 120000);
      if (r.err) {
        if (r.err.code === 'ENOENT') statusCache = null; // allow re-detect after install
        const msg = r.err.code === 'ENOENT'
          ? 'Tesseract is not installed. Install it with: sudo apt install tesseract-ocr'
          : 'Tesseract failed: ' + (r.stderr.trim().split('\n').pop() || r.err.message);
        return { ok: false, error: msg };
      }
      if (p.tsv) {
        const parsed = core.parseTsv(r.stdout);
        return { ok: true, text: parsed.text, avgConfidence: parsed.avgConfidence,
                 words: parsed.words, ms: Date.now() - started };
      }
      return { ok: true, text: r.stdout.replace(/\n+$/, ''), avgConfidence: null,
               ms: Date.now() - started };
    } catch (err) {
      return { ok: false, error: err.message };
    } finally {
      try { fs.unlinkSync(file); } catch (_) {}
    }
  });

}
async function runSmoke() {
  const out = { ok: false, checks: [] };
  try {
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('load timeout')), 20000);
      win.webContents.once('did-finish-load', () => { clearTimeout(t); resolve(); });
    });
    await new Promise((r) => setTimeout(r, 700));
    out.app = await win.webContents.executeJavaScript(`(async () => {
   await new Promise((r) => setTimeout(r, 900));
   const banner = document.querySelector('#engineBanner').textContent;
   const c = document.createElement('canvas'); c.width = 640; c.height = 200;
   const x = c.getContext('2d'); x.fillStyle = '#f3e7d3'; x.fillRect(0, 0, 640, 200);
   x.fillStyle = '#14100d'; x.font = '700 64px sans-serif'; x.fillText('HELLO OCR', 40, 120);
   const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
   const dt = new DataTransfer();
   dt.items.add(new File([blob], 'smoke-ocr.png', { type: 'image/png' }));
   const input = document.querySelector('#fileInput');
   input.files = dt.files;
   input.dispatchEvent(new Event('change'));
   await new Promise((r) => setTimeout(r, 900));
   const previewShown = !document.querySelector('#previewPanel').hidden;
   const honest = /Tesseract/.test(banner);
   const runEnabled = !document.querySelector('#runBtn').disabled;
   return { ok: previewShown && honest, banner: banner.slice(0, 140), previewShown, runEnabled };
 })()`);
    const drawer = await win.webContents.executeJavaScript(`(() => {
      document.querySelector('#menuBtn').click();
      const d = document.querySelector('#drawer');
      const r = d.querySelector('.arj-menu-foot').getBoundingClientRect();
      return { open: d.classList.contains('is-open'),
               footInView: r.bottom <= window.innerHeight + 1 && r.top >= 0,
               menuLinks: d.querySelectorAll('.arj-links a').length };
    })()`);
    await new Promise((r) => setTimeout(r, 350));
    out.drawer = drawer;
    await win.webContents.executeJavaScript(`document.querySelector('#drawerClose').click()`);
    if (process.env.ARJO_OCR_SHOT) {
      const image = await win.webContents.capturePage();
      fs.writeFileSync(process.env.ARJO_OCR_SHOT, image.toPNG());
    }
    for (const [w, h] of [[1120, 760], [820, 620], [520, 700], [480, 560]]) {
      win.setSize(w, h);
      await new Promise((r) => setTimeout(r, 320));
      const report = await win.webContents.executeJavaScript(`(() => {
        const de = document.documentElement;
        const footer = document.querySelector('.arj-footer');
        const main = document.querySelector('main');
        const fr = footer.getBoundingClientRect(); const mr = main.getBoundingClientRect();
        let worst = 0;
        document.querySelectorAll('.card,.panel,.toolbar,.banner').forEach((el) => {
          worst = Math.max(worst, el.scrollWidth - el.clientWidth);
        });
        return { innerW: window.innerWidth, scrollW: de.scrollWidth, clientW: de.clientWidth,
          hOverflow: de.scrollWidth > de.clientWidth + 1, cardOverflow: worst,
          footerOverlapsMain: fr.top < mr.bottom - 1,
          links: document.querySelectorAll('.arj-links a').length,
          copyText: (document.querySelector('.arj-footer .arj-copy') || {}).textContent || '',
          hasGuide: !!document.querySelector('#view-guide'),
          bridge: typeof window.appApi, core: typeof window.OcrCore };
      })()`);
      out.checks.push({ size: w + 'x' + h, ...report });
    }
    out.ok = drawer.open && drawer.footInView && drawer.menuLinks === 3 &&
      (!out.app || out.app.ok !== false) &&
      out.checks.every((c) => !c.hOverflow && c.cardOverflow <= 1 && !c.footerOverlapsMain &&
        c.links === 6 && c.copyText.trim() === '© A.R.J' && c.hasGuide &&
        c.bridge === 'object' && c.core === 'object');
  } catch (err) { out.error = err.message; }
  console.log('ARJO_OCR_SMOKE ' + JSON.stringify(out));
  app.exit(out.ok ? 0 : 1);
}
const gotLock = app.requestSingleInstanceLock();
if (!gotLock && !SMOKE) { app.quit(); } else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    if (SMOKE) {
      const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'arjo-ocr-smoke-'));
      app.setPath('userData', dir);
    }
    
    registerIpc();
    createWindow();
    if (SMOKE) runSmoke();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  
}
