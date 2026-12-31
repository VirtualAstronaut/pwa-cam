import { CATEGORIES, FILTERS, FILTER_BY_ID, applyErrorDiffusion } from './filters.js';
import { VERT_SRC, FRAG_SRC, computeCrop } from './shaders.js';
import { dbAdd, dbList, dbDelete, dbClear, buildZipBlob } from './gallery.js';
import { createRailSelector } from './rails.js';
import { playShutter, playTimerTick } from './sound.js';

// ---------- State ----------

const RATIOS = ['4:3', '1:1', '16:9'];
const RATIO_VAL = { '4:3': 4 / 3, '1:1': 1, '16:9': 16 / 9 };
const RATIO_ZOOM = { '16:9': 1.0, '4:3': 1.18, '1:1': 1.38 };
const GRIDS = ['off', 'thirds', 'golden'];
const GRID_LABEL = { off: 'OFF', thirds: '3×3', golden: 'GOLD' };
const TIMERS = [0, 3, 10];
const TIMER_LABEL = { 0: 'OFF', 3: '3S', 10: '10S' };

function loadFavorites() {
  try {
    const parsed = JSON.parse(localStorage.getItem('pwa_cam_favs') || '[]');
    return Array.isArray(parsed) ? parsed.filter((id) => FILTER_BY_ID.has(id) && id !== 'normal') : [];
  } catch {
    return [];
  }
}

const defaultOrient = window.innerHeight >= window.innerWidth ? 'portrait' : 'landscape';

const state = {
  uiMode: localStorage.getItem('pwa_cam_ui') || 'minimal',           // 'minimal' | 'camera'
  theme: localStorage.getItem('pwa_cam_theme') || 'dark',            // 'dark' | 'light'
  orient: localStorage.getItem('pwa_cam_orient') || defaultOrient,   // 'portrait' | 'landscape'
  saveMode: localStorage.getItem('pwa_cam_save') || 'batch',         // 'batch' | 'instant'
  grid: localStorage.getItem('pwa_cam_grid') || 'off',               // 'off' | 'thirds' | 'golden'
  timerSec: Number(localStorage.getItem('pwa_cam_timer') || 0),      // 0 | 3 | 10
  soundOn: localStorage.getItem('pwa_cam_sound') !== 'false',        // default on
  favorites: loadFavorites(),
  exposure: 0,        // -2.0 .. +2.0 EV
  pinchZoom: 1.0,     // 1.0 .. 4.0x
  menuOpen: false,
  quickOpen: false,
  countdownId: null,
  countdownLeft: 0,
  catIndex: 0,        // Index into upper category rail (0 = Normal)
  subIndex: 0,        // Index into active category presets (lower rail)
  filterId: 'normal',
  strength: 100,
  ratio: '4:3',
  facing: 'environment',
  mirror: false,
  stream: null,
  staticImage: null,
  recording: false,
  recorder: null,
  recChunks: [],
  recStart: 0,
  recTimer: null,
  galleryUrls: [],
  batchItems: [],
  cameraStarting: false,
  glLost: false,
};

// ---------- DOM ----------

const $ = (id) => document.getElementById(id);
const els = {
  app: $('app'),
  vfStage: $('vf-stage'),
  canvas: $('viewfinder'),
  video: $('source-video'),
  flash: $('flash'),
  compGrid: $('comp-grid'),
  vfBadge: $('vf-badge'),
  countdown: $('countdown'),
  emptyState: $('empty-state'),
  emptyMsg: $('empty-msg'),
  retryCamBtn: $('retry-cam-btn'),
  openPhotoBtn: $('open-photo-btn'),
  fileInput: $('file-input'),
  orientToggle: $('orient-toggle'),
  menuToggle: $('menu-toggle'),
  settingsPage: $('settings-page'),
  settingsClose: $('settings-close'),
  uiToggle: $('ui-toggle'),
  themeRow: $('theme-row'),
  themeToggle: $('theme-toggle'),
  saveModeBtn: $('save-mode-btn'),
  menuExportBtn: $('menu-export-btn'),
  setGridBtn: $('set-grid-btn'),
  setTimerBtn: $('set-timer-btn'),
  evSlider: $('ev-slider'),
  evVal: $('ev-val'),
  evResetBtn: $('ev-reset-btn'),
  zoomSlider: $('zoom-slider'),
  zoomVal: $('zoom-val'),
  zoomResetBtn: $('zoom-reset-btn'),
  soundToggle: $('sound-toggle'),
  testSoundBody: $('test-sound-body'),
  testSoundGrid: $('test-sound-grid'),
  quickTray: $('quick-tray'),
  quickToggle: $('quick-toggle'),
  favBtn: $('fav-btn'),
  timerBtn: $('timer-btn'),
  gridBtn: $('grid-btn'),
  randBtn: $('rand-btn'),
  catRail: $('cat-rail'),
  catTrack: $('cat-track'),
  subRail: $('sub-rail'),
  subTrack: $('sub-track'),
  ratioBtn: $('ratio-btn'),
  camBtn: $('cam-btn'),
  mirrorBtn: $('mirror-btn'),
  galleryBtn: $('gallery-btn'),
  galleryCount: $('gallery-count'),
  strengthSlider: $('strength-slider'),
  strengthVal: $('strength-val'),
  shutterBtn: $('shutter-btn'),
  recBtn: $('rec-btn'),
  recDot: $('rec-dot'),
  recTime: $('rec-time'),
  // Readouts (visible in realistic camera mode)
  hudFilter: $('hud-filter'),
  hudRatio: $('hud-ratio'),
  hudZoom: $('hud-zoom'),
  hudEv: $('hud-ev'),
  hudMir: $('hud-mir'),
  hudFps: $('hud-fps'),
  // Gallery modal
  galleryModal: $('gallery-modal'),
  galleryGrid: $('gallery-grid'),
  storagePct: $('storage-pct'),
  gallerySelect: $('gallery-select'),
  gallerySelectBar: $('gallery-select-bar'),
  gallerySelectCount: $('gallery-select-count'),
  selShare: $('sel-share'),
  selZip: $('sel-zip'),
  selDel: $('sel-del'),
  galleryExport: $('gallery-export'),
  galleryClose: $('gallery-close'),
  galleryClear: $('gallery-clear'),
  lightbox: $('lightbox'),
  lightboxMedia: $('lightbox-media'),
  lightboxMeta: $('lightbox-meta'),
  lightboxEdit: $('lightbox-edit'),
  lightboxShare: $('lightbox-share'),
  lightboxDownload: $('lightbox-download'),
  lightboxDelete: $('lightbox-delete'),
  lightboxClose: $('lightbox-close'),
  toast: $('toast'),
};

// ---------- WebGL2 Setup ----------

let gl = null;
let program = null;
let tex = null;
let uniforms = {};
let fpsCount = 0;
let fpsLast = performance.now();
let startedAt = performance.now();
let lastFrameOk = false;

function compileShader(type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(sh) || 'Shader compile failed');
  }
  return sh;
}

function initGL() {
  gl = els.canvas.getContext('webgl2', {
    antialias: false,
    alpha: false,
    preserveDrawingBuffer: true, // Needed for clean still capture / canvas.captureStream
    powerPreference: 'high-performance',
  });
  if (!gl) {
    showError('WebGL2 is not supported on this browser.');
    return false;
  }

  const vs = compileShader(gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl.FRAGMENT_SHADER, FRAG_SRC);
  program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) || 'Program link failed');
  }
  gl.useProgram(program);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, 'aPos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  for (const name of ['uTex', 'uRes', 'uSrcRes', 'uCrop', 'uFilter', 'uStrength', 'uMirror', 'uExposure', 'uTime']) {
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  gl.uniform1i(uniforms.uTex, 0);
  return true;
}


function effectiveZoom() {
  return RATIO_ZOOM[state.ratio] * state.pinchZoom;
}

function resizeCanvasForSource(srcW, srcH) {
  const rect = els.canvas.parentElement.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  // Keep viewfinder canvas locked to its steady container (ratio changes adjust zoom, not box size).
  const w = Math.max(240, Math.round(rect.width * dpr));
  const h = Math.max(240, Math.round(rect.height * dpr));
  const scale = Math.min(1, 1280 / Math.max(w, h));
  const targetW = Math.max(240, Math.round(w * scale));
  const targetH = Math.max(240, Math.round(h * scale));
  if (els.canvas.width !== targetW || els.canvas.height !== targetH) {
    els.canvas.width = targetW;
    els.canvas.height = targetH;
  }
  return computeCrop(srcW, srcH, els.canvas.width, els.canvas.height, effectiveZoom());
}

function renderSource(source, srcW, srcH, filterId, strength, mirror, targetW, targetH, zoom = effectiveZoom(), exposure = state.exposure) {
  const crop = targetW && targetH
    ? computeCrop(srcW, srcH, targetW, targetH, zoom)
    : resizeCanvasForSource(srcW, srcH);

  if (targetW && targetH && (els.canvas.width !== targetW || els.canvas.height !== targetH)) {
    els.canvas.width = targetW;
    els.canvas.height = targetH;
  }

  gl.viewport(0, 0, els.canvas.width, els.canvas.height);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);

  const f = FILTER_BY_ID.get(filterId) || FILTER_BY_ID.get('normal');
  gl.uniform2f(uniforms.uRes, els.canvas.width, els.canvas.height);
  gl.uniform2f(uniforms.uSrcRes, srcW, srcH);
  gl.uniform4f(uniforms.uCrop, crop[0], crop[1], crop[2], crop[3]);
  gl.uniform1i(uniforms.uFilter, f.shaderId);
  gl.uniform1f(uniforms.uStrength, strength);
  gl.uniform1f(uniforms.uMirror, mirror ? 1.0 : 0.0);
  gl.uniform1f(uniforms.uExposure, exposure);
  gl.uniform1f(uniforms.uTime, (performance.now() - startedAt) / 1000);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

function renderLoop(now) {
  if (gl && !state.glLost) {
    if (state.staticImage) {
      els.emptyState.hidden = true;
      renderSource(
        state.staticImage,
        state.staticImage.naturalWidth || state.staticImage.width,
        state.staticImage.naturalHeight || state.staticImage.height,
        state.filterId,
        state.strength / 100,
        state.mirror
      );
      lastFrameOk = true;
    } else if (els.video.readyState >= 2 && els.video.videoWidth > 0) {
      els.emptyState.hidden = true;
      renderSource(
        els.video,
        els.video.videoWidth,
        els.video.videoHeight,
        state.filterId,
        state.strength / 100,
        state.mirror
      );
      lastFrameOk = true;
    }
  }

  fpsCount++;
  if (now - fpsLast >= 600) {
    const fps = Math.round((fpsCount * 1000) / (now - fpsLast));
    els.hudFps.textContent = `${Math.min(fps, 60)} FPS`;
    fpsCount = 0;
    fpsLast = now;
  }

  requestAnimationFrame(renderLoop);
}

// ---------- Camera ----------

function showError(msg) {
  els.emptyMsg.textContent = msg;
  els.emptyState.hidden = false;
}

async function startCamera() {
  if (state.cameraStarting) return;
  state.cameraStarting = true;
  state.staticImage = null;
  stopStream();

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    state.cameraStarting = false;
    showError('Camera API unavailable here. Open a photo to test filters.');
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: state.facing },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
    });
    state.stream = stream;
    els.video.srcObject = stream;
    els.video.setAttribute('playsinline', '');
    els.video.muted = true;
    await els.video.play();
    els.emptyState.hidden = true;
  } catch (err) {
    const denied = err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
    showError(
      denied
        ? 'Camera permission blocked. Allow access or open a photo.'
        : 'No camera found. Open a photo to try every filter.'
    );
  } finally {
    state.cameraStarting = false;
  }
}

// iOS Safari pauses or ends getUserMedia video after opening gallery/lightbox or backgrounding.
function ensureCameraLive() {
  if (state.staticImage || state.cameraStarting) return;
  const track = state.stream?.getVideoTracks?.()[0];
  if (!state.stream || !track || track.readyState !== 'live') {
    startCamera();
    return;
  }
  if (els.video.paused || els.video.ended) {
    els.video.play().catch(() => startCamera());
  }
}

function stopStream() {
  if (state.stream) {
    for (const track of state.stream.getTracks()) track.stop();
    state.stream = null;
  }
}

// ---------- Capture & Record ----------

function flashEffect() {
  els.flash.classList.remove('go');
  void els.flash.offsetWidth;
  els.flash.classList.add('go');
  if (navigator.vibrate) navigator.vibrate(14);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

function captureDimensions(srcW, srcH, zoom = 1.0) {
  const r = RATIO_VAL[state.ratio];
  const isPortrait = state.orient === 'portrait' && r !== 1;
  const aspect = isPortrait ? 1 / r : r;

  // Imported photos export at native cropped resolution (capped safely at GPU texture limit / 4096px).
  if (state.staticImage && srcW > 0 && srcH > 0) {
    const maxTex = Math.min((gl && gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096, 4096);
    const srcA = srcW / srcH;
    let cropW = srcA > aspect ? srcH * aspect : srcW;
    let cropH = srcA > aspect ? srcH : srcW / aspect;
    cropW = Math.max(16, cropW / zoom);
    cropH = Math.max(16, cropH / zoom);
    const scale = Math.min(1, maxTex / Math.max(cropW, cropH));
    return [Math.round(cropW * scale), Math.round(cropH * scale)];
  }

  const maxLong = 1280;
  if (aspect >= 1) {
    return [maxLong, Math.round(maxLong / aspect)];
  }
  return [Math.round(maxLong * aspect), maxLong];
}

async function saveCapture(record) {
  try {
    await dbAdd(record);
    await refreshGalleryCount();
  } catch (err) {
    console.warn('IndexedDB save failed:', err);
    downloadBlob(record.blob, record.name);
    const isQuota = err && (err.name === 'QuotaExceededError' || err.code === 22);
    toast(isQuota ? 'Gallery full · saved directly' : `Saved directly (${err?.name || 'storage error'})`);
    return;
  }

  if (state.saveMode === 'instant') {
    downloadBlob(record.blob, record.name);
    toast(`Saved ${record.filter}`);
  } else {
    state.batchItems.push({ name: record.name, blob: record.blob });
    syncUIState();
    toast(`Queued ${state.batchItems.length} · Batch`);
  }
}

async function exportZip(items, clearBatch = false) {
  if (!items.length) {
    toast('Nothing to save');
    return;
  }
  const zip = await buildZipBlob(items);
  downloadBlob(zip, `pwa-cam_${stamp()}.zip`);
  if (clearBatch) {
    state.batchItems = [];
    syncUIState();
  }
  toast(`Saved ${items.length} in ZIP`);
}

function cancelCountdown() {
  if (state.countdownId) {
    clearInterval(state.countdownId);
    state.countdownId = null;
  }
  state.countdownLeft = 0;
  els.countdown.hidden = true;
}

function capturePhoto() {
  if (!lastFrameOk || !gl) {
    toast('Start camera or open a photo first');
    return;
  }
  if (state.countdownId) {
    cancelCountdown();
    toast('Timer cancelled');
    return;
  }
  if (state.timerSec > 0) {
    state.countdownLeft = state.timerSec;
    els.countdown.textContent = String(state.countdownLeft);
    els.countdown.hidden = false;
    if (state.soundOn) playTimerTick(false);
    state.countdownId = setInterval(() => {
      state.countdownLeft -= 1;
      if (state.countdownLeft <= 0) {
        cancelCountdown();
        if (state.soundOn) playTimerTick(true);
        capturePhotoNow();
      } else {
        els.countdown.textContent = String(state.countdownLeft);
        if (state.soundOn) playTimerTick(false);
      }
    }, 1000);
    return;
  }
  capturePhotoNow();
}

async function capturePhotoNow() {
  if (!lastFrameOk || !gl) return;
  if (state.soundOn) playShutter(state.uiMode);
  flashEffect();
  const filter = FILTER_BY_ID.get(state.filterId) || FILTER_BY_ID.get('normal');
  const src = state.staticImage || els.video;
  const srcW = state.staticImage ? state.staticImage.naturalWidth : els.video.videoWidth;
  const srcH = state.staticImage ? state.staticImage.naturalHeight : els.video.videoHeight;
  const prevW = els.canvas.width;
  const prevH = els.canvas.height;
  const zoom = effectiveZoom();
  const [outW, outH] = captureDimensions(srcW, srcH, zoom);

  const needsRaw = filter.id !== 'normal' || state.exposure !== 0;
  let outCanvas = null;
  let rawCanvas = null;

  if (needsRaw) {
    // Capture unfiltered zero-EV frame first so RE-EDIT is truly non-destructive.
    renderSource(src, srcW, srcH, 'normal', 1.0, state.mirror, outW, outH, zoom, 0.0);
    rawCanvas = document.createElement('canvas');
    rawCanvas.width = outW;
    rawCanvas.height = outH;
    rawCanvas.getContext('2d').drawImage(els.canvas, 0, 0);
  }

  if (filter.stillDither) {
    let snap = rawCanvas;
    if (state.exposure !== 0 || !snap) {
      renderSource(src, srcW, srcH, 'normal', 1.0, state.mirror, outW, outH, zoom, state.exposure);
      snap = document.createElement('canvas');
      snap.width = outW;
      snap.height = outH;
      snap.getContext('2d').drawImage(els.canvas, 0, 0);
    }
    outCanvas = applyErrorDiffusion(snap, filter.stillDither, state.strength / 100);
  } else {
    renderSource(src, srcW, srcH, state.filterId, state.strength / 100, state.mirror, outW, outH, zoom, state.exposure);
    outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    outCanvas.getContext('2d').drawImage(els.canvas, 0, 0);
  }

  // Restore live viewfinder size immediately.
  renderSource(src, srcW, srcH, state.filterId, state.strength / 100, state.mirror, prevW, prevH, zoom, state.exposure);

  const quality = state.staticImage ? 0.95 : 0.92;
  const blob = await new Promise((res) => outCanvas.toBlob(res, 'image/jpeg', quality));
  if (!blob) {
    toast('Capture failed');
    return;
  }

  const rawBlob = rawCanvas
    ? await new Promise((res) => rawCanvas.toBlob(res, 'image/jpeg', quality))
    : null;

  await saveCapture({
    type: 'image',
    mime: 'image/jpeg',
    blob,
    rawBlob,
    name: `pwa-cam_${filter.id}_${stamp()}.jpg`,
    filter: filter.name,
    filterId: filter.id,
    strength: state.strength,
    exposure: state.exposure,
    ratio: state.ratio,
    createdAt: Date.now(),
  });
}

function pickVideoMime() {
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  return candidates.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
}

function toggleRecording() {
  if (state.recording) {
    state.recorder?.stop();
    return;
  }
  if (!lastFrameOk || !els.canvas.captureStream || !window.MediaRecorder) {
    toast('Video recording unavailable in this browser');
    return;
  }

  const mime = pickVideoMime();
  const stream = els.canvas.captureStream(30);
  let recorder;
  try {
    recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  } catch {
    toast('Unable to start recorder');
    return;
  }

  state.recChunks = [];
  state.recorder = recorder;
  state.recording = true;
  state.recStart = Date.now();
  els.app.dataset.recording = 'true';
  els.recBtn.classList.add('active');
  els.recTime.hidden = false;
  els.recTime.textContent = '00:00';
  if (navigator.vibrate) navigator.vibrate(20);

  state.recTimer = setInterval(() => {
    const sec = Math.floor((Date.now() - state.recStart) / 1000);
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    els.recTime.textContent = `${m}:${s}`;
  }, 250);

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) state.recChunks.push(e.data);
  };

  recorder.onstop = async () => {
    clearInterval(state.recTimer);
    state.recording = false;
    els.app.dataset.recording = 'false';
    els.recBtn.classList.remove('active');
    els.recTime.hidden = true;
    stream.getTracks().forEach((t) => t.stop());

    const actualMime = recorder.mimeType || mime || 'video/webm';
    const ext = actualMime.includes('mp4') ? 'mp4' : 'webm';
    const blob = new Blob(state.recChunks, { type: actualMime });
    const filter = FILTER_BY_ID.get(state.filterId) || FILTER_BY_ID.get('normal');
    await saveCapture({
      type: 'video',
      mime: actualMime,
      blob,
      name: `pwa-cam_${filter.id}_${stamp()}.${ext}`,
      filter: filter.name,
      ratio: state.ratio,
      createdAt: Date.now(),
    });
  };

  recorder.start(200);
}

// ---------- Gallery ----------

let activeItem = null;
let galleryItems = [];
let selectMode = false;
const selectedIds = new Set();

function revokeGalleryUrls() {
  for (const u of state.galleryUrls) URL.revokeObjectURL(u);
  state.galleryUrls = [];
}

async function refreshStoragePct() {
  if (!navigator.storage?.estimate) {
    els.storagePct.textContent = '';
    return;
  }
  try {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    if (quota > 0) {
      const pct = Math.min(100, Math.round((usage / quota) * 100));
      els.storagePct.textContent = `${pct}%`;
    } else {
      els.storagePct.textContent = '';
    }
  } catch {
    els.storagePct.textContent = '';
  }
}

function canShareFiles(items) {
  if (!navigator.share || !navigator.canShare || !items.length) return false;
  try {
    const files = items.map((it) => new File([it.blob], it.name, { type: it.mime }));
    return navigator.canShare({ files });
  } catch {
    return false;
  }
}

function getSelectedItems() {
  return galleryItems.filter((it) => selectedIds.has(it.id));
}

function syncSelectBar() {
  els.gallerySelect.textContent = selectMode ? 'DONE' : 'SELECT';
  els.gallerySelect.classList.toggle('active', selectMode);
  els.gallerySelectBar.hidden = !selectMode;
  const sel = getSelectedItems();
  els.gallerySelectCount.textContent = `${sel.length} SELECTED`;
  els.selShare.hidden = !canShareFiles(sel);
  els.selZip.disabled = sel.length === 0;
  els.selDel.disabled = sel.length === 0;
}

async function refreshGalleryCount() {
  try {
    const items = await dbList();
    els.galleryCount.textContent = items.length ? String(items.length) : '';
  } catch {
    els.galleryCount.textContent = '';
  }
}

async function openGallery() {
  revokeGalleryUrls();
  els.galleryGrid.innerHTML = '';
  selectedIds.clear();
  try {
    galleryItems = await dbList();
  } catch {
    galleryItems = [];
  }
  refreshStoragePct();
  syncSelectBar();

  if (!galleryItems.length) {
    const empty = document.createElement('p');
    empty.className = 'gallery-empty';
    empty.textContent = 'No captures yet.';
    els.galleryGrid.appendChild(empty);
  } else {
    for (const item of galleryItems) {
      const url = URL.createObjectURL(item.blob);
      state.galleryUrls.push(url);

      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'gallery-tile';
      tile.setAttribute('aria-label', `${item.filter} ${item.type}`);

      if (item.type === 'video') {
        const vid = document.createElement('video');
        vid.src = url;
        vid.muted = true;
        vid.playsInline = true;
        tile.appendChild(vid);
        const badge = document.createElement('span');
        badge.className = 'tile-badge';
        badge.textContent = 'VID';
        tile.appendChild(badge);
      } else {
        const img = document.createElement('img');
        img.src = url;
        img.alt = item.filter;
        img.loading = 'lazy';
        tile.appendChild(img);
      }

      const cap = document.createElement('span');
      cap.className = 'tile-cap';
      cap.textContent = item.filter;
      tile.appendChild(cap);

      tile.addEventListener('click', () => {
        if (selectMode) {
          if (selectedIds.has(item.id)) selectedIds.delete(item.id);
          else selectedIds.add(item.id);
          tile.classList.toggle('selected', selectedIds.has(item.id));
          syncSelectBar();
        } else {
          openLightbox(item, url);
        }
      });
      els.galleryGrid.appendChild(tile);
    }
  }

  els.galleryModal.hidden = false;
}

function canShareFile(item) {
  return canShareFiles(item ? [item] : []);
}

function openLightbox(item, url) {
  activeItem = item;
  els.lightboxMedia.innerHTML = '';
  if (item.type === 'video') {
    const vid = document.createElement('video');
    vid.src = url;
    vid.controls = true;
    vid.playsInline = true;
    vid.autoplay = true;
    els.lightboxMedia.appendChild(vid);
  } else {
    const img = document.createElement('img');
    img.src = url;
    img.alt = item.filter;
    els.lightboxMedia.appendChild(img);
  }
  els.lightboxMeta.textContent = `${item.filter} · ${item.ratio} · ${new Date(item.createdAt).toLocaleString()}`;
  els.lightboxEdit.hidden = item.type !== 'image';
  els.lightboxShare.hidden = !canShareFile(item);
  els.lightbox.hidden = false;
}

function closeLightbox() {
  // Explicitly release any lightbox video session before resuming live camera on iOS Safari.
  const vid = els.lightboxMedia.querySelector('video');
  if (vid) {
    vid.pause();
    vid.removeAttribute('src');
    vid.load();
  }
  els.lightbox.hidden = true;
  els.lightboxMedia.innerHTML = '';
  activeItem = null;
  if (els.galleryModal.hidden) ensureCameraLive();
}

// ---------- UI Rendering ----------

let toastTimer = null;
function toast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 1800);
}

let badgeTimer = null;
function showVfBadge(text) {
  els.vfBadge.textContent = text;
  els.vfBadge.hidden = false;
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(() => { els.vfBadge.hidden = true; }, 1100);
}

function formatEv(v) {
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}`;
}

function syncUIState() {
  els.app.dataset.ui = state.uiMode;
  els.app.dataset.theme = state.theme;
  els.app.dataset.orient = state.orient;
  els.app.dataset.ratio = state.ratio;

  els.compGrid.dataset.grid = state.grid;
  els.gridBtn.textContent = `GRID: ${GRID_LABEL[state.grid]}`;
  els.setGridBtn.textContent = GRID_LABEL[state.grid];
  els.timerBtn.textContent = `TIMER: ${TIMER_LABEL[state.timerSec]}`;
  els.setTimerBtn.textContent = TIMER_LABEL[state.timerSec];

  const isFav = state.favorites.includes(state.filterId);
  els.favBtn.classList.toggle('active', isFav);
  els.favBtn.setAttribute('aria-pressed', String(isFav));
  els.favBtn.disabled = state.filterId === 'normal';

  els.quickTray.hidden = !state.quickOpen;
  els.quickToggle.classList.toggle('active', state.quickOpen);
  els.quickToggle.setAttribute('aria-expanded', String(state.quickOpen));

  els.orientToggle.textContent = state.orient === 'portrait' ? 'PORTRAIT' : 'LANDSCAPE';
  els.orientToggle.setAttribute('aria-label', state.orient === 'portrait' ? 'Current layout: portrait. Switch to landscape' : 'Current layout: landscape. Switch to portrait');
  els.uiToggle.textContent = state.uiMode === 'minimal' ? 'GRID' : 'BODY';
  els.uiToggle.setAttribute('aria-label', state.uiMode === 'minimal' ? 'Current UI: minimal grid. Switch to camera body' : 'Current UI: camera body. Switch to minimal grid');
  els.themeToggle.textContent = state.theme === 'dark' ? 'DARK' : 'LIGHT';
  els.themeToggle.setAttribute('aria-label', state.theme === 'dark' ? 'Current theme: dark. Switch to light' : 'Current theme: light. Switch to dark');
  els.themeRow.hidden = state.uiMode === 'camera';
  els.soundToggle.textContent = state.soundOn ? 'ON' : 'OFF';
  els.soundToggle.setAttribute('aria-pressed', String(state.soundOn));
  els.saveModeBtn.textContent = state.saveMode === 'batch' ? 'BATCH' : 'INSTANT';
  els.menuExportBtn.hidden = state.batchItems.length === 0;
  els.menuExportBtn.textContent = `SAVE BATCH (${state.batchItems.length})`;
  els.settingsPage.hidden = !state.menuOpen;
  els.menuToggle.setAttribute('aria-expanded', String(state.menuOpen));
  els.menuToggle.classList.toggle('active', state.menuOpen);

  els.evVal.textContent = formatEv(state.exposure);
  els.evSlider.value = String(Math.round(state.exposure * 10));
  els.zoomVal.textContent = `${state.pinchZoom.toFixed(1)}×`;
  els.zoomSlider.value = String(Math.round(state.pinchZoom * 10));

  els.ratioBtn.textContent = state.ratio;
  els.mirrorBtn.textContent = state.mirror ? 'ON' : 'OFF';
  els.mirrorBtn.classList.toggle('active', state.mirror);
  els.mirrorBtn.setAttribute('aria-pressed', String(state.mirror));
  els.camBtn.textContent = state.facing === 'user' ? 'FRONT' : 'REAR';

  const f = FILTER_BY_ID.get(state.filterId) || FILTER_BY_ID.get('normal');
  els.hudFilter.textContent = f.code;
  els.hudRatio.textContent = state.ratio;
  els.hudZoom.textContent = `${effectiveZoom().toFixed(1)}×`;
  els.hudEv.textContent = formatEv(state.exposure);
  els.hudMir.textContent = state.mirror ? 'MIR' : 'RAW';
  els.strengthVal.textContent = `${state.strength}%`;
  els.strengthSlider.value = String(state.strength);

  document.documentElement.dataset.theme = state.theme;
  localStorage.setItem('pwa_cam_ui', state.uiMode);
  localStorage.setItem('pwa_cam_theme', state.theme);
  localStorage.setItem('pwa_cam_orient', state.orient);
  localStorage.setItem('pwa_cam_save', state.saveMode);
  localStorage.setItem('pwa_cam_grid', state.grid);
  localStorage.setItem('pwa_cam_timer', String(state.timerSec));
  localStorage.setItem('pwa_cam_sound', String(state.soundOn));
  localStorage.setItem('pwa_cam_favs', JSON.stringify(state.favorites));
}


// ---------- Wire Events ----------

const rails = createRailSelector({
  catRail: els.catRail,
  catTrack: els.catTrack,
  subRail: els.subRail,
  subTrack: els.subTrack,
  categories: CATEGORIES,
  filters: FILTERS,
  filterById: FILTER_BY_ID,
  state,
  onSync: syncUIState,
  onToast: toast,
});

function cycleGrid() {
  state.grid = GRIDS[(GRIDS.indexOf(state.grid) + 1) % GRIDS.length];
  syncUIState();
}

function cycleTimer() {
  state.timerSec = TIMERS[(TIMERS.indexOf(state.timerSec) + 1) % TIMERS.length];
  syncUIState();
}

function toggleFavorite() {
  if (state.filterId === 'normal') return;
  const currentCat = rails.getCatItems()[state.catIndex];
  const prevCatId = currentCat ? currentCat.id : null;
  const idx = state.favorites.indexOf(state.filterId);
  if (idx >= 0) {
    state.favorites.splice(idx, 1);
    toast('Removed from Fav');
  } else {
    state.favorites.push(state.filterId);
    toast('Added to ★ Fav');
  }
  rails.refresh(prevCatId);
  syncUIState();
}

function randomizeFilter() {
  const pool = FILTERS.filter((f) => f.id !== 'normal' && f.id !== state.filterId);
  if (!pool.length) return;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  rails.jumpToFilter(pick.id);
  if (navigator.vibrate) navigator.vibrate(10);
  toast(pick.name);
}

function bindViewfinderGestures() {
  let activeId = null;
  let axis = null; // null | 'ev' | 'zoom'
  let startX = 0;
  let startY = 0;
  let startEv = 0;
  let startZoom = 1;
  let lastTap = 0;

  els.vfStage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || activeId !== null) return;
    activeId = e.pointerId;
    axis = null;
    startX = e.clientX;
    startY = e.clientY;
    startEv = state.exposure;
    startZoom = state.pinchZoom;
    if (els.vfStage.setPointerCapture) els.vfStage.setPointerCapture(e.pointerId);
  });

  els.vfStage.addEventListener('pointermove', (e) => {
    if (e.pointerId !== activeId) return;
    const dx = e.clientX - startX;
    const dy = startY - e.clientY;

    if (!axis && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
      axis = Math.abs(dx) > Math.abs(dy) ? 'zoom' : 'ev';
    }

    if (axis === 'zoom') {
      const z = Math.max(1.0, Math.min(4.0, startZoom + dx / 90));
      state.pinchZoom = Math.round(z * 10) / 10;
      syncUIState();
      showVfBadge(`ZOOM ${state.pinchZoom.toFixed(1)}×`);
    } else if (axis === 'ev') {
      const ev = Math.max(-2.0, Math.min(2.0, startEv + dy / 90));
      state.exposure = Math.round(ev * 10) / 10;
      syncUIState();
      showVfBadge(`EV ${formatEv(state.exposure)}`);
    }
  });

  const end = (e) => {
    if (e.pointerId !== activeId) return;
    const wasTap = !axis;
    activeId = null;
    axis = null;
    if (els.vfStage.hasPointerCapture && els.vfStage.hasPointerCapture(e.pointerId)) {
      els.vfStage.releasePointerCapture(e.pointerId);
    }
    if (wasTap && !e.target.closest('button')) {
      const now = Date.now();
      if (now - lastTap < 300) {
        state.exposure = 0;
        state.pinchZoom = 1.0;
        syncUIState();
        showVfBadge('RESET · EV 0.0 · 1×');
      }
      lastTap = now;
    }
  };

  els.vfStage.addEventListener('pointerup', end);
  els.vfStage.addEventListener('pointercancel', end);
}

function wireEvents() {
  els.orientToggle.addEventListener('click', () => {
    state.orient = state.orient === 'portrait' ? 'landscape' : 'portrait';
    syncUIState();
    requestAnimationFrame(rails.recenter);
  });

  els.menuToggle.addEventListener('click', () => {
    state.menuOpen = !state.menuOpen;
    syncUIState();
  });

  els.settingsClose.addEventListener('click', () => {
    state.menuOpen = false;
    syncUIState();
    requestAnimationFrame(rails.recenter);
    ensureCameraLive();
  });

  els.quickToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    state.quickOpen = !state.quickOpen;
    syncUIState();
  });

  els.quickTray.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => {
    if (state.quickOpen) {
      state.quickOpen = false;
      syncUIState();
    }
  });

  els.favBtn.addEventListener('click', toggleFavorite);
  els.timerBtn.addEventListener('click', cycleTimer);
  els.setTimerBtn.addEventListener('click', cycleTimer);
  els.gridBtn.addEventListener('click', cycleGrid);
  els.setGridBtn.addEventListener('click', cycleGrid);
  els.randBtn.addEventListener('click', randomizeFilter);

  els.evSlider.addEventListener('input', () => {
    state.exposure = Number(els.evSlider.value) / 10;
    syncUIState();
  });
  els.evResetBtn.addEventListener('click', () => {
    state.exposure = 0;
    syncUIState();
  });

  els.zoomSlider.addEventListener('input', () => {
    state.pinchZoom = Number(els.zoomSlider.value) / 10;
    syncUIState();
  });
  els.zoomResetBtn.addEventListener('click', () => {
    state.pinchZoom = 1.0;
    syncUIState();
  });

  els.soundToggle.addEventListener('click', () => {
    state.soundOn = !state.soundOn;
    syncUIState();
  });
  els.testSoundBody.addEventListener('click', () => playShutter('camera'));
  els.testSoundGrid.addEventListener('click', () => playShutter('minimal'));

  els.uiToggle.addEventListener('click', () => {
    state.uiMode = state.uiMode === 'minimal' ? 'camera' : 'minimal';
    syncUIState();
    requestAnimationFrame(rails.recenter);
  });

  els.themeToggle.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    syncUIState();
  });

  els.saveModeBtn.addEventListener('click', () => {
    state.saveMode = state.saveMode === 'batch' ? 'instant' : 'batch';
    syncUIState();
    toast(state.saveMode === 'batch' ? 'Batch save on (non-blocking)' : 'Instant download on');
  });

  els.menuExportBtn.addEventListener('click', async () => {
    state.menuOpen = false;
    syncUIState();
    await exportZip(state.batchItems, true);
  });

  els.ratioBtn.addEventListener('click', () => {
    const next = (RATIOS.indexOf(state.ratio) + 1) % RATIOS.length;
    state.ratio = RATIOS[next];
    syncUIState();
    toast(`${state.ratio} · ${effectiveZoom().toFixed(1)}×`);
  });

  els.mirrorBtn.addEventListener('click', () => {
    state.mirror = !state.mirror;
    syncUIState();
  });

  els.camBtn.addEventListener('click', async () => {
    state.facing = state.facing === 'user' ? 'environment' : 'user';
    state.mirror = state.facing === 'user';
    syncUIState();
    await startCamera();
  });

  els.strengthSlider.addEventListener('input', () => {
    state.strength = Number(els.strengthSlider.value);
    syncUIState();
  });

  els.shutterBtn.addEventListener('click', capturePhoto);
  els.recBtn.addEventListener('click', toggleRecording);
  els.galleryBtn.addEventListener('click', openGallery);
  els.retryCamBtn.addEventListener('click', startCamera);

  els.openPhotoBtn.addEventListener('click', () => els.fileInput.click());
  els.fileInput.addEventListener('change', () => {
    const file = els.fileInput.files?.[0];
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      stopStream();
      state.staticImage = img;
      state.mirror = false;
      els.emptyState.hidden = true;
      syncUIState();
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      toast('Could not load image');
    };
    img.src = url;
    els.fileInput.value = '';
  });

  els.gallerySelect.addEventListener('click', () => {
    selectMode = !selectMode;
    selectedIds.clear();
    for (const tile of els.galleryGrid.querySelectorAll('.gallery-tile')) {
      tile.classList.remove('selected');
    }
    syncSelectBar();
  });

  els.selShare.addEventListener('click', async () => {
    const sel = getSelectedItems();
    if (!sel.length) return;
    try {
      const files = sel.map((it) => new File([it.blob], it.name, { type: it.mime }));
      await navigator.share({ files, title: `pwa-cam (${sel.length})` });
    } catch (err) {
      if (err && err.name !== 'AbortError') toast('Share unavailable');
    }
  });

  els.selZip.addEventListener('click', async () => {
    const sel = getSelectedItems();
    if (!sel.length) return;
    await exportZip(sel, false);
  });

  els.selDel.addEventListener('click', async () => {
    const sel = getSelectedItems();
    if (!sel.length) return;
    if (!confirm(`Delete ${sel.length} selected capture${sel.length > 1 ? 's' : ''}?`)) return;
    for (const it of sel) await dbDelete(it.id);
    selectMode = false;
    selectedIds.clear();
    await refreshGalleryCount();
    openGallery();
  });

  els.galleryExport.addEventListener('click', async () => {
    try {
      const items = await dbList();
      if (!items.length) {
        toast('Nothing to save');
        return;
      }
      await exportZip(items, true);
      if (confirm('ZIP downloaded. Clear all saved captures?')) {
        await dbClear();
        state.batchItems = [];
        selectMode = false;
        selectedIds.clear();
        syncUIState();
        await refreshGalleryCount();
        openGallery();
      }
    } catch {
      toast('Could not export ZIP');
    }
  });

  els.galleryClose.addEventListener('click', () => {
    selectMode = false;
    selectedIds.clear();
    els.galleryModal.hidden = true;
    revokeGalleryUrls();
    ensureCameraLive();
  });

  els.galleryClear.addEventListener('click', async () => {
    if (!confirm('Delete all saved captures?')) return;
    await dbClear();
    state.batchItems = [];
    selectMode = false;
    selectedIds.clear();
    syncUIState();
    await refreshGalleryCount();
    openGallery();
  });

  els.lightboxClose.addEventListener('click', closeLightbox);
  els.lightboxEdit.addEventListener('click', () => {
    if (!activeItem || activeItem.type !== 'image') return;
    const item = activeItem;
    const hasOriginal = !!(item.rawBlob || item.filterId === 'normal');
    const sourceBlob = item.rawBlob || item.blob;
    const url = URL.createObjectURL(sourceBlob);
    const img = new Image();
    img.onload = () => {
      stopStream();
      state.staticImage = img;
      state.mirror = false;
      state.pinchZoom = 1.0;
      state.strength = hasOriginal ? (item.strength ?? 100) : 100;
      state.exposure = hasOriginal ? (item.exposure ?? 0) : 0;
      els.emptyState.hidden = true;
      closeLightbox();
      selectMode = false;
      selectedIds.clear();
      els.galleryModal.hidden = true;
      revokeGalleryUrls();
      rails.jumpToFilter(hasOriginal ? (item.filterId || 'normal') : 'normal');
      URL.revokeObjectURL(url);
      toast(hasOriginal ? 'Editing original frame' : 'Original unavailable · editing copy');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      toast('Could not load photo');
    };
    img.src = url;
  });
  els.lightboxShare.addEventListener('click', async () => {
    if (!activeItem) return;
    try {
      const file = new File([activeItem.blob], activeItem.name, { type: activeItem.mime });
      await navigator.share({ files: [file], title: `pwa-cam · ${activeItem.filter}` });
    } catch (err) {
      if (err && err.name !== 'AbortError') toast('Share unavailable');
    }
  });
  els.lightboxDownload.addEventListener('click', () => {
    if (activeItem) downloadBlob(activeItem.blob, activeItem.name);
  });
  els.lightboxDelete.addEventListener('click', async () => {
    if (!activeItem) return;
    await dbDelete(activeItem.id);
    closeLightbox();
    await refreshGalleryCount();
    openGallery();
  });

  bindViewfinderGestures();
  window.addEventListener('resize', rails.recenter);

  // Keyboard shortcuts (desktop camera feel).
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'Escape') {
      if (state.menuOpen) {
        state.menuOpen = false;
        syncUIState();
        requestAnimationFrame(rails.recenter);
      } else if (state.quickOpen) {
        state.quickOpen = false;
        syncUIState();
      } else if (!els.lightbox.hidden) closeLightbox();
      else if (!els.galleryModal.hidden) {
        els.galleryModal.hidden = true;
        revokeGalleryUrls();
        ensureCameraLive();
      }
    } else if (e.code === 'Space' && els.galleryModal.hidden && els.lightbox.hidden && !state.menuOpen) {
      e.preventDefault();
      capturePhoto();
    } else if (e.key === 'r' || e.key === 'R') {
      toggleRecording();
    } else if (e.key === 'm' || e.key === 'M') {
      state.mirror = !state.mirror;
      syncUIState();
    }
  });

  // Resume camera automatically when returning from iOS photo viewer / app switcher / tabs.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && els.galleryModal.hidden && els.lightbox.hidden) ensureCameraLive();
  });
  window.addEventListener('pageshow', () => {
    if (els.galleryModal.hidden && els.lightbox.hidden) ensureCameraLive();
  });
  window.addEventListener('focus', () => {
    if (els.galleryModal.hidden && els.lightbox.hidden) ensureCameraLive();
  });

  els.canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state.glLost = true;
  });
  els.canvas.addEventListener('webglcontextrestored', () => {
    state.glLost = false;
    initGL();
    ensureCameraLive();
  });
}

// ---------- Boot ----------

function registerSW() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

syncUIState();
rails.init();
wireEvents();
refreshGalleryCount();
registerSW();
navigator.storage?.persist?.().catch(() => {});

if (initGL()) {
  requestAnimationFrame(renderLoop);
  startCamera();
}

