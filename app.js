import { CATEGORIES, FILTERS, FILTER_BY_ID, applyErrorDiffusion } from './filters.js';

// ---------- Shaders ----------

const VERT_SRC = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uRes;
uniform vec2 uSrcRes;
uniform vec4 uCrop;      // (offsetX, offsetY, scaleX, scaleY)
uniform int uFilter;
uniform float uStrength;
uniform float uMirror;
uniform float uTime;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec2 toSrcUv(vec2 uv) {
  if (uMirror > 0.5) uv.x = 1.0 - uv.x;
  return clamp(uCrop.xy + uv * uCrop.zw, 0.0005, 0.9995);
}

vec3 sampleSrc(vec2 uv) {
  return texture(uTex, toSrcUv(uv)).rgb;
}

vec3 adjustSat(vec3 c, float s) {
  float g = luma(c);
  return clamp(mix(vec3(g), c, s), 0.0, 1.0);
}

vec3 adjustContrast(vec3 c, float k) {
  return clamp((c - 0.5) * k + 0.5, 0.0, 1.0);
}

vec3 sCurve(vec3 c, float amt) {
  vec3 s = c * c * (3.0 - 2.0 * c);
  return mix(c, s, amt);
}

// Exact recursive Bayer matrices (no dynamic array indexing on mobile GPUs).
float bayer2(vec2 a) {
  a = floor(a);
  return fract(a.x * 0.5 + a.y * a.y * 0.75);
}
float bayer4(vec2 a) {
  return bayer2(0.5 * a) * 0.25 + bayer2(a);
}
float bayer8(vec2 a) {
  return bayer4(0.5 * a) * 0.25 + bayer2(a);
}

vec3 gameboyPalette(float v) {
  if (v < 0.25) return vec3(0.059, 0.220, 0.059);
  if (v < 0.50) return vec3(0.188, 0.384, 0.188);
  if (v < 0.75) return vec3(0.545, 0.675, 0.059);
  return vec3(0.608, 0.737, 0.059);
}

vec3 applyFilter(vec3 base, vec2 uv, vec2 px) {
  float minDim = min(uRes.x, uRes.y);
  float grainTick = floor(uTime * 12.0);
  float grain = (hash(px + grainTick * 17.3) - 0.5);
  vec2 centered = uv - 0.5;
  float vig = 1.0 - dot(centered, centered) * 0.85;

  // 0: Normal
  if (uFilter == 0) return base;

  // 1: Mono
  if (uFilter == 1) {
    float g = luma(base);
    return vec3(g);
  }

  // 2: Noir
  if (uFilter == 2) {
    float g = dot(base, vec3(0.35, 0.55, 0.10));
    g = smoothstep(0.10, 0.88, g);
    g = pow(max(g, 0.0), 1.18);
    return vec3(clamp(g + grain * 0.025, 0.0, 1.0));
  }

  // 3: Silvertone
  if (uFilter == 3) {
    float g = luma(base);
    g = mix(0.07, 0.98, pow(g, 0.84));
    g = mix(g, g * g * (3.0 - 2.0 * g), 0.35);
    return clamp(vec3(g * 0.98, g * 0.99, g * 1.02), 0.0, 1.0);
  }

  // 4: B&W Film (Tri-X / HP5 style)
  if (uFilter == 4) {
    float g = dot(base, vec3(0.36, 0.52, 0.12));
    g = mix(0.04, 0.96, g);
    g = sCurve(vec3(g), 0.72).r;
    g += grain * 0.075 * (0.45 + 0.55 * (1.0 - abs(g * 2.0 - 1.0)));
    return vec3(clamp(g * mix(0.86, 1.0, vig), 0.0, 1.0));
  }

  // 5: Stark B&W
  if (uFilter == 5) {
    float g = luma(base);
    g = smoothstep(0.22, 0.74, g);
    g = pow(max(g, 0.0), 1.25);
    return vec3(clamp(g, 0.0, 1.0));
  }

  // 6: Nothing Glyph Matrix (circular dot-matrix portrait display)
  if (uFilter == 6) {
    float cells = 52.0;
    float cellSize = max(4.0, floor(minDim / cells));
    vec2 cellIdx = floor(px / cellSize);
    vec2 cellUv = (cellIdx + 0.5) * cellSize / uRes;
    vec3 sc = sampleSrc(cellUv);
    float g = dot(sc, vec3(0.33, 0.56, 0.11));
    g = smoothstep(0.08, 0.92, g);
    // 6 discrete LED brightness steps like Glyph Matrix hardware.
    float q = floor(g * 6.0 + 0.35) / 6.0;
    vec2 local = fract(px / cellSize) - 0.5;
    float d = length(local);
    float rad = mix(0.14, 0.43, pow(q, 0.65));
    float dotMask = 1.0 - smoothstep(rad - 0.07, rad + 0.07, d);
    // Subtle dark bezel ring between LED dots.
    float led = mix(0.03, mix(0.16, 1.0, q), dotMask * step(0.06, q));
    return vec3(led * 0.98, led * 0.98, led);
  }

  // 7: Nothing B&W (analog contrast + subtle punch)
  if (uFilter == 7) {
    float g = dot(base, vec3(0.34, 0.56, 0.10));
    g = sCurve(vec3(g), 0.85).r;
    g = mix(0.025, 0.98, g);
    g = pow(max(g, 0.0), 1.06);
    g += grain * 0.055;
    return vec3(clamp(g * mix(0.90, 1.0, vig), 0.0, 1.0));
  }

  // 8: Lenticular (vertical optical-shift ribbed print)
  if (uFilter == 8) {
    float ribs = max(48.0, floor(uRes.x / 7.0));
    float ribPos = fract(uv.x * ribs);
    float lens = (ribPos - 0.5) * 2.0;
    float shift = lens * 0.011;
    vec3 cR = sampleSrc(vec2(uv.x + shift * 1.15, uv.y));
    vec3 cG = sampleSrc(vec2(uv.x + shift * 0.35, uv.y));
    vec3 cB = sampleSrc(vec2(uv.x - shift * 0.75, uv.y));
    vec3 c = vec3(cR.r, cG.g, cB.b);
    float ridge = 0.86 + 0.22 * sin(ribPos * 3.14159);
    float groove = smoothstep(0.0, 0.12, ribPos) * smoothstep(1.0, 0.88, ribPos);
    c = sCurve(c, 0.35) * ridge * mix(0.76, 1.0, groove);
    return clamp(c, 0.0, 1.0);
  }

  // 9: iPhone 7 (authentic 2016 Apple P3 look: rich natural blacks, warm daylight tone, crisp contrast)
  if (uFilter == 9) {
    vec2 texel = 0.85 / uRes;
    vec3 blur = (
      sampleSrc(uv + vec2(texel.x, 0.0)) +
      sampleSrc(uv - vec2(texel.x, 0.0)) +
      sampleSrc(uv + vec2(0.0, texel.y)) +
      sampleSrc(uv - vec2(0.0, texel.y))
    ) * 0.25;
    // Slight natural optical softening without losing crisp 12MP clarity.
    vec3 c = mix(base, blur, 0.10);
    // Grounded 2016 non-Deep-Fusion contrast (no milky shadow lift).
    c = sCurve(c, 0.36);
    c = pow(max(c, 0.0), vec3(1.04));
    float g = luma(c);
    // Warm-golden P3 daylight balance in mids/highs while keeping blacks neutral.
    vec3 balance = mix(vec3(0.99, 1.00, 1.01), vec3(1.045, 1.012, 0.942), smoothstep(0.18, 0.88, g));
    c *= balance;
    // Punchy natural saturation (not desaturated, not neon).
    c = adjustSat(c, 1.12);
    // Subtle crisp highlight rolloff & light edge vignette.
    c += max(blur - 0.82, 0.0) * vec3(0.14, 0.12, 0.08);
    float shMask = 1.0 - smoothstep(0.05, 0.45, g);
    c += vec3(grain * 0.012) * (0.25 + 0.75 * shMask);
    return clamp(c * mix(0.95, 1.0, vig), 0.0, 1.0);
  }

  // 10: Vivid
  if (uFilter == 10) {
    vec3 c = sCurve(base, 0.42);
    c = adjustSat(c, 1.38);
    return clamp(c * 1.03, 0.0, 1.0);
  }

  // 11: Vivid Warm
  if (uFilter == 11) {
    vec3 c = sCurve(base, 0.42);
    c = adjustSat(c, 1.32);
    c *= vec3(1.07, 1.02, 0.90);
    return clamp(c * 1.02, 0.0, 1.0);
  }

  // 12: Vivid Cool
  if (uFilter == 12) {
    vec3 c = sCurve(base, 0.42);
    c = adjustSat(c, 1.30);
    c *= vec3(0.92, 1.01, 1.08);
    return clamp(c * 1.02, 0.0, 1.0);
  }

  // 13: Dramatic
  if (uFilter == 13) {
    vec3 c = adjustContrast(base, 1.24);
    c = pow(max(c, 0.0), vec3(1.08));
    c = adjustSat(c, 0.78);
    return clamp(c * mix(0.88, 1.0, vig), 0.0, 1.0);
  }

  // 14: Dramatic Warm
  if (uFilter == 14) {
    vec3 c = adjustContrast(base, 1.22);
    c = pow(max(c, 0.0), vec3(1.06));
    c = adjustSat(c, 0.80);
    c *= vec3(1.09, 1.01, 0.86);
    return clamp(c * mix(0.88, 1.0, vig), 0.0, 1.0);
  }

  // 15: Dramatic Cool
  if (uFilter == 15) {
    vec3 c = adjustContrast(base, 1.22);
    c = pow(max(c, 0.0), vec3(1.08));
    c = adjustSat(c, 0.76);
    c *= vec3(0.90, 0.99, 1.11);
    return clamp(c * mix(0.88, 1.0, vig), 0.0, 1.0);
  }

  // 16: Rich Contrast (Photographic Style)
  if (uFilter == 16) {
    vec3 c = sCurve(base, 0.62);
    c = pow(max(c, 0.0), vec3(1.05));
    c = adjustSat(c, 1.10);
    return clamp(c, 0.0, 1.0);
  }

  // 17: Vibrant (Photographic Style)
  if (uFilter == 17) {
    vec3 c = pow(max(base, 0.0), vec3(0.92));
    c = adjustSat(c, 1.26);
    c = sCurve(c, 0.25);
    return clamp(c, 0.0, 1.0);
  }

  // 18: Warm (Photographic Style)
  if (uFilter == 18) {
    float g = luma(base);
    vec3 tint = mix(vec3(1.0), vec3(1.08, 1.02, 0.89), smoothstep(0.08, 0.92, g));
    return clamp(base * tint, 0.0, 1.0);
  }

  // 19: Cool (Photographic Style)
  if (uFilter == 19) {
    float g = luma(base);
    vec3 tint = mix(vec3(0.94, 0.99, 1.06), vec3(0.96, 1.0, 1.04), g);
    return clamp(base * tint, 0.0, 1.0);
  }

  // 20: Cozy (Photographic Style)
  if (uFilter == 20) {
    vec3 c = mix(vec3(0.045, 0.032, 0.025), base, 0.92);
    c *= vec3(1.07, 1.01, 0.90);
    c = adjustSat(c, 0.94);
    c = sCurve(c, 0.22);
    return clamp(c + grain * 0.02, 0.0, 1.0);
  }

  // 21: Bright (Photographic Style)
  if (uFilter == 21) {
    vec3 c = pow(max(base, 0.0), vec3(0.80));
    c = mix(c, vec3(1.0), 0.05);
    c = adjustSat(c, 1.06);
    return clamp(c, 0.0, 1.0);
  }

  // 22: Pixelate
  if (uFilter == 22) {
    float bs = max(2.0, floor(mix(2.0, minDim / 42.0, max(uStrength, 0.15))));
    vec2 puv = (floor(px / bs) + 0.5) * bs / uRes;
    return sampleSrc(puv);
  }

  // 23: Game Boy (DMG-01 4-shade LCD)
  if (uFilter == 23) {
    float bs = max(3.0, floor(minDim / 96.0));
    vec2 cell = floor(px / bs);
    vec2 puv = (cell + 0.5) * bs / uRes;
    float g = luma(sampleSrc(puv));
    g = smoothstep(0.05, 0.95, g);
    float d = (bayer2(cell) - 0.5) * 0.22;
    vec3 col = gameboyPalette(clamp(g + d, 0.0, 1.0));
    // Faint DMG pixel grid spacing.
    vec2 f = fract(px / bs);
    float grid = step(0.10, f.x) * step(0.10, f.y);
    return col * mix(0.88, 1.0, grid);
  }

  // 24: CRT Scanlines
  if (uFilter == 24) {
    float warp = dot(centered, centered) * 0.09;
    vec2 cuv = centered * (1.0 + warp) + 0.5;
    if (cuv.x < 0.0 || cuv.x > 1.0 || cuv.y < 0.0 || cuv.y > 1.0) return vec3(0.02);
    vec2 ca = vec2(0.0022, 0.0);
    vec3 c = vec3(
      sampleSrc(cuv + ca).r,
      sampleSrc(cuv).g,
      sampleSrc(cuv - ca).b
    );
    float scan = 0.78 + 0.22 * sin(px.y * 1.65);
    float triad = mod(floor(px.x), 3.0);
    vec3 mask = triad < 1.0 ? vec3(1.06, 0.94, 0.94)
              : triad < 2.0 ? vec3(0.94, 1.06, 0.94)
              :               vec3(0.94, 0.94, 1.06);
    c = c * scan * mask * 1.08;
    return clamp(c * mix(0.68, 1.0, vig), 0.0, 1.0);
  }

  // Ordered dithers (scale dot size slightly so they stay legible on HiDPI phones).
  vec2 dpx = floor(px / max(1.0, floor(minDim / 360.0)));
  vec3 ink = vec3(0.055, 0.055, 0.062);
  vec3 paper = vec3(0.96, 0.955, 0.94);

  // 25: Bayer 2x2
  if (uFilter == 25) {
    float g = smoothstep(0.06, 0.94, luma(base));
    float t = bayer2(dpx);
    return mix(ink, paper, step(t, g));
  }

  // 26: Bayer 4x4 (also 30: Atkinson live preview approximation)
  if (uFilter == 26 || uFilter == 30) {
    float g = luma(base);
    g = uFilter == 30 ? clamp((g - 0.5) * 1.24 + 0.52, 0.0, 1.0) : smoothstep(0.04, 0.96, g);
    float t = bayer4(dpx);
    return mix(ink, paper, step(t, g));
  }

  // 27: Bayer 8x8 (also 31: Floyd-Steinberg live preview approximation)
  if (uFilter == 27 || uFilter == 31) {
    float g = smoothstep(0.03, 0.97, luma(base));
    float t = bayer8(dpx);
    return mix(ink, paper, step(t, g));
  }

  // 28: Halftone Dots (rotated newsprint screen)
  if (uFilter == 28) {
    float angle = 0.785398; // 45 deg
    float s = sin(angle), c = cos(angle);
    vec2 rpx = mat2(c, -s, s, c) * px;
    float cell = max(5.0, floor(minDim / 78.0));
    vec2 f = fract(rpx / cell) - 0.5;
    float g = clamp(luma(base), 0.0, 1.0);
    float radius = sqrt(1.0 - g) * 0.56;
    float dotInk = 1.0 - smoothstep(radius - 0.06, radius + 0.06, length(f));
    return mix(paper, ink, dotInk);
  }

  // 29: Line Screen (engraved diagonal lines)
  if (uFilter == 29) {
    float angle = 0.58;
    float s = sin(angle), c = cos(angle);
    vec2 rpx = mat2(c, -s, s, c) * px;
    float cell = max(4.0, floor(minDim / 92.0));
    float f = abs(fract(rpx.y / cell) - 0.5);
    float g = clamp(luma(base), 0.0, 1.0);
    float w = (1.0 - g) * 0.48;
    float lineInk = 1.0 - smoothstep(w - 0.04, w + 0.04, f);
    return mix(paper, ink, lineInk);
  }

  return base;
}

void main() {
  vec2 srcUv = toSrcUv(vUv);
  vec3 base = texture(uTex, srcUv).rgb;
  vec3 filtered = applyFilter(base, vUv, gl_FragCoord.xy);
  // Pixelate already incorporates strength in block size; still crossfade smoothly at low values.
  vec3 outCol = mix(base, filtered, uStrength);
  fragColor = vec4(outCol, 1.0);
}
`;

// ---------- IndexedDB Gallery ----------

const DB_NAME = 'pwa_cam_gallery';
const STORE = 'media';

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbAdd(item) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).add(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function dbList() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result.reverse());
    req.onerror = () => reject(req.error);
  });
}

async function dbDelete(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function dbClear() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ---------- Zero-Dependency ZIP Writer (STORE mode for already-compressed JPG/MP4/WebM) ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32Bytes(u8) {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function buildZipBlob(items) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const item of items) {
    const nameBytes = enc.encode(item.name);
    const data = new Uint8Array(await item.blob.arrayBuffer());
    const crc = crc32Bytes(data);

    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);
    localParts.push(lh, data);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    centralParts.push(ch);

    offset += lh.length + data.length;
  }

  let centralSize = 0;
  for (const p of centralParts) centralSize += p.length;

  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, items.length, true);
  ev.setUint16(10, items.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  return new Blob([...localParts, ...centralParts, end], { type: 'application/zip' });
}

// ---------- Arch Dial Config ----------

const INNER_CATS = [{ id: 'normal', label: 'Normal' }, ...CATEGORIES];
const ARCH_CX = 180;
const ARCH_CY = 198;
const ARCH_H = 128;
const ARCH_R_OUT = 152;
const ARCH_R_IN = 108;
const ARCH_STEP_OUT = 31; // deg between presets on outer arch
const ARCH_STEP_IN = 30;  // deg between categories on inner arch

// ---------- State ----------

const RATIOS = ['4:3', '1:1', '16:9'];
const RATIO_VAL = { '4:3': 4 / 3, '1:1': 1, '16:9': 16 / 9 };
const RATIO_ZOOM = { '16:9': 1.0, '4:3': 1.18, '1:1': 1.38 };

const defaultOrient = window.innerHeight >= window.innerWidth ? 'portrait' : 'landscape';

const state = {
  uiMode: localStorage.getItem('pwa_cam_ui') || 'minimal',           // 'minimal' | 'camera'
  theme: localStorage.getItem('pwa_cam_theme') || 'dark',            // 'dark' | 'light'
  orient: localStorage.getItem('pwa_cam_orient') || defaultOrient,   // 'portrait' | 'landscape'
  saveMode: localStorage.getItem('pwa_cam_save') || 'batch',         // 'batch' | 'instant'
  selectorMode: localStorage.getItem('pwa_cam_selector') || 'dial',  // 'dial' | 'bar'
  menuOpen: false,
  cat: 'bw',
  innerCat: 'normal', // Highlighted category on inner arch ('normal' | cat.id)
  outerIndex: 0,      // Active center index on outer arch (float while dragging)
  innerIndex: 0,      // Active center index on inner arch (float while dragging)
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
  canvas: $('viewfinder'),
  video: $('source-video'),
  flash: $('flash'),
  emptyState: $('empty-state'),
  emptyMsg: $('empty-msg'),
  retryCamBtn: $('retry-cam-btn'),
  openPhotoBtn: $('open-photo-btn'),
  fileInput: $('file-input'),
  orientToggle: $('orient-toggle'),
  menuToggle: $('menu-toggle'),
  settingsMenu: $('settings-menu'),
  uiToggle: $('ui-toggle'),
  themeRow: $('theme-row'),
  themeToggle: $('theme-toggle'),
  saveModeBtn: $('save-mode-btn'),
  selectorModeBtn: $('selector-mode-btn'),
  menuExportBtn: $('menu-export-btn'),
  archSelector: $('arch-selector'),
  archTicks: $('arch-ticks'),
  archOuter: $('arch-outer'),
  archInner: $('arch-inner'),
  flatSelector: $('flat-selector'),
  ratioBtn: $('ratio-btn'),
  camBtn: $('cam-btn'),
  mirrorBtn: $('mirror-btn'),
  galleryBtn: $('gallery-btn'),
  galleryCount: $('gallery-count'),
  catTabs: $('cat-tabs'),
  filterStrip: $('filter-strip'),
  strengthSlider: $('strength-slider'),
  strengthVal: $('strength-val'),
  shutterBtn: $('shutter-btn'),
  recBtn: $('rec-btn'),
  recDot: $('rec-dot'),
  recTime: $('rec-time'),
  normalBtn: $('normal-btn'),
  // Readouts (visible in realistic camera mode)
  hudFilter: $('hud-filter'),
  hudRatio: $('hud-ratio'),
  hudZoom: $('hud-zoom'),
  hudMir: $('hud-mir'),
  hudFps: $('hud-fps'),
  // Gallery modal
  galleryModal: $('gallery-modal'),
  galleryGrid: $('gallery-grid'),
  galleryExport: $('gallery-export'),
  galleryClose: $('gallery-close'),
  galleryClear: $('gallery-clear'),
  lightbox: $('lightbox'),
  lightboxMedia: $('lightbox-media'),
  lightboxMeta: $('lightbox-meta'),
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

  for (const name of ['uTex', 'uRes', 'uSrcRes', 'uCrop', 'uFilter', 'uStrength', 'uMirror', 'uTime']) {
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  gl.uniform1i(uniforms.uTex, 0);
  return true;
}

function computeCrop(srcW, srcH, dstW, dstH, zoom = 1.0) {
  const srcA = srcW / srcH;
  const dstA = dstW / dstH;
  let sx = 1, sy = 1;
  if (srcA > dstA) {
    sx = dstA / srcA;
  } else {
    sy = srcA / dstA;
  }
  sx /= zoom;
  sy /= zoom;
  return [(1 - sx) * 0.5, (1 - sy) * 0.5, sx, sy];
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
  return computeCrop(srcW, srcH, els.canvas.width, els.canvas.height, RATIO_ZOOM[state.ratio]);
}

function renderSource(source, srcW, srcH, filterId, strength, mirror, targetW, targetH, zoom = RATIO_ZOOM[state.ratio]) {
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

function captureDimensions() {
  const r = RATIO_VAL[state.ratio];
  const isPortrait = state.orient === 'portrait' && r !== 1;
  const aspect = isPortrait ? 1 / r : r;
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
  } catch {
    // Fallback to immediate download only if IndexedDB rejects (e.g. storage full).
    downloadBlob(record.blob, record.name);
    toast('Saved directly (gallery full)');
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

async function capturePhoto() {
  if (!lastFrameOk || !gl) {
    toast('Start camera or open a photo first');
    return;
  }

  flashEffect();
  const filter = FILTER_BY_ID.get(state.filterId) || FILTER_BY_ID.get('normal');
  const src = state.staticImage || els.video;
  const srcW = state.staticImage ? state.staticImage.naturalWidth : els.video.videoWidth;
  const srcH = state.staticImage ? state.staticImage.naturalHeight : els.video.videoHeight;
  const prevW = els.canvas.width;
  const prevH = els.canvas.height;
  const [outW, outH] = captureDimensions();
  const zoom = RATIO_ZOOM[state.ratio];

  let outCanvas = null;
  if (filter.stillDither) {
    renderSource(src, srcW, srcH, 'normal', 1.0, state.mirror, outW, outH, zoom);
    const snap = document.createElement('canvas');
    snap.width = outW;
    snap.height = outH;
    snap.getContext('2d').drawImage(els.canvas, 0, 0);
    outCanvas = applyErrorDiffusion(snap, filter.stillDither, state.strength / 100);
  } else {
    renderSource(src, srcW, srcH, state.filterId, state.strength / 100, state.mirror, outW, outH, zoom);
    outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    outCanvas.getContext('2d').drawImage(els.canvas, 0, 0);
  }

  // Restore live viewfinder size immediately.
  renderSource(src, srcW, srcH, state.filterId, state.strength / 100, state.mirror, prevW, prevH, zoom);

  const blob = await new Promise((res) => outCanvas.toBlob(res, 'image/jpeg', 0.92));
  if (!blob) {
    toast('Capture failed');
    return;
  }

  await saveCapture({
    type: 'image',
    mime: 'image/jpeg',
    blob,
    name: `pwa-cam_${filter.id}_${stamp()}.jpg`,
    filter: filter.name,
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

function revokeGalleryUrls() {
  for (const u of state.galleryUrls) URL.revokeObjectURL(u);
  state.galleryUrls = [];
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
  let items = [];
  try {
    items = await dbList();
  } catch {
    items = [];
  }

  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'gallery-empty';
    empty.textContent = 'No captures yet.';
    els.galleryGrid.appendChild(empty);
  } else {
    for (const item of items) {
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

      tile.addEventListener('click', () => openLightbox(item, url));
      els.galleryGrid.appendChild(tile);
    }
  }

  els.galleryModal.hidden = false;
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

function syncUIState() {
  els.app.dataset.ui = state.uiMode;
  els.app.dataset.theme = state.theme;
  els.app.dataset.orient = state.orient;
  els.app.dataset.ratio = state.ratio;
  els.app.dataset.selector = state.selectorMode;

  els.orientToggle.textContent = state.orient === 'portrait' ? 'LAND' : 'PORT';
  els.orientToggle.setAttribute('aria-label', state.orient === 'portrait' ? 'Switch to landscape layout' : 'Switch to portrait layout');
  els.uiToggle.textContent = state.uiMode === 'minimal' ? 'BODY' : 'GRID';
  els.uiToggle.setAttribute('aria-label', state.uiMode === 'minimal' ? 'Switch to camera body UI' : 'Switch to minimal grid UI');
  els.themeToggle.textContent = state.theme === 'dark' ? 'LIGHT' : 'DARK';
  els.themeRow.hidden = state.uiMode === 'camera';
  els.selectorModeBtn.textContent = state.selectorMode === 'dial' ? 'DIAL' : 'BAR';
  els.archSelector.hidden = state.selectorMode !== 'dial';
  els.flatSelector.hidden = state.selectorMode !== 'bar';
  els.saveModeBtn.textContent = state.saveMode === 'batch' ? 'BATCH' : 'INSTANT';
  els.menuExportBtn.hidden = state.batchItems.length === 0;
  els.menuExportBtn.textContent = `SAVE BATCH (${state.batchItems.length})`;
  els.settingsMenu.hidden = !state.menuOpen;
  els.menuToggle.setAttribute('aria-expanded', String(state.menuOpen));
  els.menuToggle.classList.toggle('active', state.menuOpen);

  els.ratioBtn.textContent = state.ratio;
  els.mirrorBtn.classList.toggle('active', state.mirror);
  els.mirrorBtn.setAttribute('aria-pressed', String(state.mirror));
  els.camBtn.textContent = state.facing === 'user' ? 'FRONT' : 'REAR';

  const f = FILTER_BY_ID.get(state.filterId) || FILTER_BY_ID.get('normal');
  const isNormal = state.filterId === 'normal';
  els.hudFilter.textContent = f.code;
  els.hudRatio.textContent = state.ratio;
  els.hudZoom.textContent = `${RATIO_ZOOM[state.ratio].toFixed(1)}×`;
  els.hudMir.textContent = state.mirror ? 'MIR' : 'RAW';
  els.strengthVal.textContent = `${state.strength}%`;
  els.strengthSlider.value = String(state.strength);
  els.normalBtn.classList.toggle('active', isNormal);
  els.normalBtn.setAttribute('aria-pressed', String(isNormal));

  document.documentElement.dataset.theme = state.theme;
  localStorage.setItem('pwa_cam_ui', state.uiMode);
  localStorage.setItem('pwa_cam_theme', state.theme);
  localStorage.setItem('pwa_cam_orient', state.orient);
  localStorage.setItem('pwa_cam_save', state.saveMode);
  localStorage.setItem('pwa_cam_selector', state.selectorMode);
}

// ---------- Dual-Arch Rotary Dial Selector ----------

function outerItemsForCat(catId) {
  if (catId === 'normal') return [FILTER_BY_ID.get('normal')];
  return FILTERS.filter((f) => f.cat === catId);
}

function buildArchTicks() {
  const ns = 'http://www.w3.org/2000/svg';
  els.archTicks.innerHTML = '';
  for (let deg = -56; deg <= 56; deg += 4) {
    const rad = (deg * Math.PI) / 180;
    const isMajor = deg % 12 === 0;
    const r1 = 173 + (isMajor ? 0 : 3);
    const r2 = 182;
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', (ARCH_CX + r1 * Math.sin(rad)).toFixed(1));
    line.setAttribute('y1', (ARCH_CY - r1 * Math.cos(rad)).toFixed(1));
    line.setAttribute('x2', (ARCH_CX + r2 * Math.sin(rad)).toFixed(1));
    line.setAttribute('y2', (ARCH_CY - r2 * Math.cos(rad)).toFixed(1));
    line.setAttribute('class', isMajor ? 'arch-tick major' : 'arch-tick');
    els.archTicks.appendChild(line);
  }
}

function placeOnArch(el, deg, radius) {
  const rad = (deg * Math.PI) / 180;
  const xPct = ((ARCH_CX + radius * Math.sin(rad)) / 360) * 100;
  const yPct = ((ARCH_CY - radius * Math.cos(rad)) / ARCH_H) * 100;
  const abs = Math.abs(deg);
  el.style.left = `${xPct.toFixed(2)}%`;
  el.style.top = `${yPct.toFixed(2)}%`;
  el.style.transform = `translate(-50%, -50%) rotate(${(deg * 0.55).toFixed(1)}deg)`;
  el.style.opacity = abs > 64 ? '0' : (1 - Math.max(0, abs - 18) / 56).toFixed(2);
  el.style.pointerEvents = abs > 62 ? 'none' : 'auto';
}

function renderArchInner() {
  els.archInner.innerHTML = '';
  const centerIdx = state.innerIndex;
  INNER_CATS.forEach((cat, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'arch-label arch-label-in';
    btn.textContent = cat.label;
    const isActive = cat.id === state.innerCat;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
    placeOnArch(btn, (i - centerIdx) * ARCH_STEP_IN, ARCH_R_IN);
    btn.addEventListener('click', (e) => {
      if (e.currentTarget.dataset.dragged === '1') return;
      selectInnerCat(i);
    });
    els.archInner.appendChild(btn);
  });
}

function renderArchOuter() {
  els.archOuter.innerHTML = '';
  const items = outerItemsForCat(state.innerCat);
  const centerIdx = state.outerIndex;
  items.forEach((f, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'arch-label arch-label-out';
    btn.textContent = f.stillDither ? `${f.name} *` : f.name;
    btn.title = f.stillDither ? 'Live ordered preview; exact error diffusion on shutter' : f.name;
    const isActive = state.filterId === f.id;
    btn.classList.toggle('active', isActive);
    btn.classList.toggle('centered', Math.round(centerIdx) === i);
    placeOnArch(btn, (i - centerIdx) * ARCH_STEP_OUT, ARCH_R_OUT);
    btn.addEventListener('click', (e) => {
      if (e.currentTarget.dataset.dragged === '1') return;
      selectOuterPreset(i, true);
    });
    els.archOuter.appendChild(btn);
  });
}

function updateArchPositionsOnly() {
  const innerBtns = els.archInner.children;
  for (let i = 0; i < innerBtns.length; i++) {
    placeOnArch(innerBtns[i], (i - state.innerIndex) * ARCH_STEP_IN, ARCH_R_IN);
  }
  const outerBtns = els.archOuter.children;
  for (let i = 0; i < outerBtns.length; i++) {
    placeOnArch(outerBtns[i], (i - state.outerIndex) * ARCH_STEP_OUT, ARCH_R_OUT);
    outerBtns[i].classList.toggle('centered', Math.round(state.outerIndex) === i);
  }
}

function selectInnerCat(idx) {
  const clamped = Math.max(0, Math.min(INNER_CATS.length - 1, idx));
  const cat = INNER_CATS[clamped];
  state.innerIndex = clamped;
  state.innerCat = cat.id;

  if (cat.id === 'normal') {
    state.filterId = 'normal';
    state.strength = 100;
    state.outerIndex = 0;
  } else {
    state.cat = cat.id;
    const items = outerItemsForCat(cat.id);
    const activePos = items.findIndex((f) => f.id === state.filterId);
    state.outerIndex = activePos >= 0 ? activePos : 0;
    renderCategories();
    renderFilters();
  }
  if (navigator.vibrate) navigator.vibrate(6);
  renderArchInner();
  renderArchOuter();
  syncUIState();
}

function selectOuterPreset(idx, allowToggleReset = false) {
  const items = outerItemsForCat(state.innerCat);
  if (!items.length) return;
  const clamped = Math.max(0, Math.min(items.length - 1, idx));
  const f = items[clamped];
  state.outerIndex = clamped;

  if (allowToggleReset && f.id === 'normal') {
    state.filterId = 'normal';
    state.strength = 100;
    toast('Reset to Normal');
  } else if (allowToggleReset && state.filterId === f.id) {
    state.filterId = 'normal';
    state.strength = 100;
    toast('Reset to Normal');
  } else {
    state.filterId = f.id;
    if (f.stillDither) toast('Exact diffusion runs on shutter');
  }
  if (navigator.vibrate) navigator.vibrate(6);
  renderFilters();
  renderArchOuter();
  syncUIState();
}

function bindArchDrag(el) {
  let dragging = false;
  let moved = false;
  let isInner = false;
  let startX = 0;
  let startIdx = 0;
  let lastNotch = 0;

  const pxPerStep = () => (isInner ? 56 : 64);
  const maxIdx = () => (isInner ? INNER_CATS.length - 1 : outerItemsForCat(state.innerCat).length - 1);

  el.addEventListener('pointerdown', (e) => {
    const rect = el.getBoundingClientRect();
    isInner = e.clientY - rect.top > rect.height * 0.56;
    dragging = true;
    moved = false;
    startX = e.clientX;
    startIdx = isInner ? state.innerIndex : state.outerIndex;
    lastNotch = Math.round(startIdx);
  });

  el.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    if (!moved && Math.abs(dx) > 6) {
      moved = true;
      // Only capture pointer once an actual drag starts so native button clicks stay intact.
      if (el.setPointerCapture) el.setPointerCapture(e.pointerId);
      el.classList.add('dragging');
    }
    if (!moved) return;
    const next = Math.max(-0.25, Math.min(maxIdx() + 0.25, startIdx - dx / pxPerStep()));
    if (isInner) state.innerIndex = next;
    else state.outerIndex = next;
    const notch = Math.max(0, Math.min(maxIdx(), Math.round(next)));
    if (notch !== lastNotch) {
      lastNotch = notch;
      if (navigator.vibrate) navigator.vibrate(4);
    }
    updateArchPositionsOnly();
  });

  const end = (e) => {
    if (!dragging) return;
    dragging = false;
    el.classList.remove('dragging');
    if (el.hasPointerCapture && el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    if (!moved) return;
    for (const child of el.querySelectorAll('.arch-label')) child.dataset.dragged = '1';
    setTimeout(() => { for (const child of el.querySelectorAll('.arch-label')) child.dataset.dragged = ''; }, 80);
    const target = Math.max(0, Math.min(maxIdx(), Math.round(isInner ? state.innerIndex : state.outerIndex)));
    if (isInner) selectInnerCat(target);
    else selectOuterPreset(target, false);
  };

  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);

  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = el.getBoundingClientRect();
    const inner = e.clientY - rect.top > rect.height * 0.5;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(delta) < 4) return;
    const dir = delta > 0 ? 1 : -1;
    if (inner) selectInnerCat(Math.round(state.innerIndex) + dir);
    else selectOuterPreset(Math.round(state.outerIndex) + dir, false);
  }, { passive: false });
}

function renderCategories() {
  els.catTabs.innerHTML = '';
  for (const cat of CATEGORIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cat-tab';
    btn.textContent = cat.label;
    btn.classList.toggle('active', state.cat === cat.id);
    btn.addEventListener('click', () => {
      state.cat = cat.id;
      renderCategories();
      renderFilters();
    });
    els.catTabs.appendChild(btn);
  }
}

function renderFilters() {
  els.filterStrip.innerHTML = '';
  const list = FILTERS.filter((f) => f.cat === state.cat);
  for (const f of list) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'filter-pill';
    btn.classList.toggle('active', state.filterId === f.id);
    btn.textContent = f.stillDither ? `${f.name} *` : f.name;
    btn.title = f.stillDither ? 'Live ordered preview; exact error diffusion on shutter' : f.name;
    btn.addEventListener('click', () => {
      state.filterId = state.filterId === f.id ? 'normal' : f.id;
      renderFilters();
      syncUIState();
      if (f.stillDither && state.filterId === f.id) {
        toast('Exact diffusion runs on shutter');
      }
    });
    els.filterStrip.appendChild(btn);
  }
}

// ---------- Wire Events ----------

function wireEvents() {
  els.orientToggle.addEventListener('click', () => {
    state.orient = state.orient === 'portrait' ? 'landscape' : 'portrait';
    syncUIState();
  });

  els.menuToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    state.menuOpen = !state.menuOpen;
    syncUIState();
  });

  els.settingsMenu.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => {
    if (state.menuOpen) {
      state.menuOpen = false;
      syncUIState();
    }
  });

  els.uiToggle.addEventListener('click', () => {
    state.uiMode = state.uiMode === 'minimal' ? 'camera' : 'minimal';
    syncUIState();
  });

  els.themeToggle.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    syncUIState();
  });

  els.selectorModeBtn.addEventListener('click', () => {
    state.selectorMode = state.selectorMode === 'dial' ? 'bar' : 'dial';
    syncUIState();
    renderArchInner();
    renderArchOuter();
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
    toast(`${state.ratio} · ${RATIO_ZOOM[state.ratio].toFixed(1)}×`);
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

  els.normalBtn.addEventListener('click', () => {
    state.filterId = 'normal';
    state.strength = 100;
    state.innerCat = 'normal';
    state.innerIndex = 0;
    state.outerIndex = 0;
    renderFilters();
    renderArchInner();
    renderArchOuter();
    syncUIState();
    toast('Reset to Normal');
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

  els.galleryExport.addEventListener('click', async () => {
    try {
      const items = await dbList();
      await exportZip(items, true);
    } catch {
      toast('Could not export ZIP');
    }
  });

  els.galleryClose.addEventListener('click', () => {
    els.galleryModal.hidden = true;
    revokeGalleryUrls();
    ensureCameraLive();
  });

  els.galleryClear.addEventListener('click', async () => {
    if (!confirm('Delete all saved captures?')) return;
    await dbClear();
    state.batchItems = [];
    syncUIState();
    await refreshGalleryCount();
    openGallery();
  });

  els.lightboxClose.addEventListener('click', closeLightbox);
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

  // Keyboard shortcuts (desktop camera feel).
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'Escape') {
      if (state.menuOpen) {
        state.menuOpen = false;
        syncUIState();
      } else if (!els.lightbox.hidden) closeLightbox();
      else if (!els.galleryModal.hidden) {
        els.galleryModal.hidden = true;
        revokeGalleryUrls();
        ensureCameraLive();
      }
    } else if (e.code === 'Space' && els.galleryModal.hidden && els.lightbox.hidden) {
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

buildArchTicks();
renderArchInner();
renderArchOuter();
bindArchDrag(els.archSelector);
syncUIState();
renderCategories();
renderFilters();
wireEvents();
refreshGalleryCount();
registerSW();

if (initGL()) {
  requestAnimationFrame(renderLoop);
  startCamera();
}
