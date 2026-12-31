import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { CATEGORIES, FILTERS, FILTER_BY_ID, applyErrorDiffusion } from '../src/filters.js';
import { VERT_SRC, FRAG_SRC, computeCrop } from '../src/shaders.js';
import { dbAdd, dbList, dbDelete, dbClear, crc32Bytes, buildZipBlob } from '../src/gallery.js';
import { createRailSelector } from '../src/rails.js';
import { playShutter, playTimerTick } from '../src/sound.js';

test('gallery, rail, and sound module exports exist', () => {
  for (const fn of [dbAdd, dbList, dbDelete, dbClear, crc32Bytes, buildZipBlob, createRailSelector, playShutter, playTimerTick]) {
    assert.equal(typeof fn, 'function');
  }
});

test('filter catalog and shader branches stay in sync', () => {
  assert.ok(CATEGORIES.length > 0);
  assert.ok(FILTERS.length > CATEGORIES.length);
  assert.equal(VERT_SRC.startsWith('#version 300 es'), true);
  assert.equal(FRAG_SRC.startsWith('#version 300 es'), true);

  const ids = new Set();
  const shaderIds = new Set();
  const validCats = new Set(['base', ...CATEGORIES.map((c) => c.id)]);

  for (const f of FILTERS) {
    assert.ok(!ids.has(f.id), `duplicate filter id: ${f.id}`);
    ids.add(f.id);
    assert.ok(!shaderIds.has(f.shaderId), `duplicate shaderId: ${f.shaderId}`);
    shaderIds.add(f.shaderId);
    assert.ok(validCats.has(f.cat), `unknown category: ${f.cat}`);
    assert.equal(FILTER_BY_ID.get(f.id), f);
    assert.ok(FRAG_SRC.includes(`uFilter == ${f.shaderId}`), `missing GLSL branch for ${f.id} (${f.shaderId})`);
  }

  for (const cat of CATEGORIES) {
    assert.ok(FILTERS.some((f) => f.cat === cat.id), `empty category: ${cat.id}`);
  }
});

test('computeCrop centers symmetrically and scales with zoom', () => {
  // Exact aspect match at 1x -> full frame
  assert.deepEqual(computeCrop(1600, 900, 1280, 720, 1.0), [0, 0, 1, 1]);

  // Wide source into 1:1 -> crops X equally on both sides
  const [ox, oy, sx, sy] = computeCrop(1600, 800, 800, 800, 1.0);
  assert.equal(oy, 0);
  assert.equal(sy, 1);
  assert.equal(sx, 0.5);
  assert.equal(ox, 0.25);

  // Zoom 2x halves scale on both axes and stays centered
  const [zx, zy, zsx, zsy] = computeCrop(1600, 900, 1280, 720, 2.0);
  assert.equal(zsx, 0.5);
  assert.equal(zsy, 0.5);
  assert.equal(zx, 0.25);
  assert.equal(zy, 0.25);
});

test('crc32Bytes matches standard IEEE check vector', () => {
  const vec = new TextEncoder().encode('123456789');
  assert.equal(crc32Bytes(vec), 0xcbf43926);
});

test('buildZipBlob produces valid STORE zip archive with exact payload', async () => {
  const payloadA = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  const payloadB = new TextEncoder().encode('hello-pwa-cam');

  const blob = await buildZipBlob([
    { name: 'shot-1.jpg', blob: new Blob([payloadA]) },
    { name: 'note-ü.txt', blob: new Blob([payloadB]) },
  ]);

  const bytes = new Uint8Array(await blob.arrayBuffer());
  const dv = new DataView(bytes.buffer);

  // Local file header signature
  assert.equal(dv.getUint32(0, true), 0x04034b50);
  const nameLen = dv.getUint16(26, true);
  const dataOffset = 30 + nameLen;
  assert.equal(dv.getUint32(14, true), crc32Bytes(payloadA));
  assert.equal(dv.getUint32(18, true), payloadA.length);
  assert.deepEqual(bytes.slice(dataOffset, dataOffset + payloadA.length), payloadA);

  // End of central directory signature at tail (22 bytes, zero comment)
  const eocd = bytes.length - 22;
  assert.equal(dv.getUint32(eocd, true), 0x06054b50);
  assert.equal(dv.getUint16(eocd + 8, true), 2);
  assert.equal(dv.getUint16(eocd + 10, true), 2);
  const cdOffset = dv.getUint32(eocd + 16, true);
  assert.equal(dv.getUint32(cdOffset, true), 0x02014b50);
});

test('applyErrorDiffusion returns source at strength 0 and outputs 1-bit ink/paper at 1', () => {
  const w = 16;
  const h = 16;
  const pixels = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const v = Math.round((i / (w * h - 1)) * 255);
    pixels[i * 4] = v;
    pixels[i * 4 + 1] = v;
    pixels[i * 4 + 2] = v;
    pixels[i * 4 + 3] = 255;
  }

  const prevDoc = globalThis.document;
  let captured = null;
  globalThis.document = {
    createElement() {
      return {
        width: 0,
        height: 0,
        getContext() {
          return {
            drawImage() {},
            getImageData: () => ({ data: new Uint8ClampedArray(pixels) }),
            putImageData(img) { captured = img.data; },
            save() {},
            restore() {},
          };
        },
      };
    },
  };

  try {
    const src = { width: w, height: h };
    assert.equal(applyErrorDiffusion(src, 'atkinson', 0), src);

    for (const algo of ['atkinson', 'floyd-steinberg']) {
      captured = null;
      applyErrorDiffusion(src, algo, 1);
      assert.ok(captured, `${algo} should write imageData`);
      for (let i = 0; i < w * h; i++) {
        const r = captured[i * 4];
        assert.ok(r === 14 || r === 245, `${algo} produced non-binary value ${r}`);
      }
    }
  } finally {
    globalThis.document = prevDoc;
  }
});

test('HTML IDs, CSS braces, manifest icons, and sw.js cache list are valid', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const css = fs.readFileSync('src/styles.css', 'utf8');
  const appSrc = fs.readFileSync('src/app.js', 'utf8');
  const swSrc = fs.readFileSync('sw.js', 'utf8');
  const manifest = JSON.parse(fs.readFileSync('manifest.json', 'utf8'));

  // Every $('id') reference in src/app.js exists in index.html
  for (const m of appSrc.matchAll(/\$\((['"])([^'"]+)\1\)/g)) {
    assert.ok(html.includes(`id="${m[2]}"`), `missing DOM id: ${m[2]}`);
  }

  // Balanced CSS braces
  const opens = (css.match(/\{/g) || []).length;
  const closes = (css.match(/\}/g) || []).length;
  assert.equal(opens, closes, `unbalanced CSS braces: ${opens} vs ${closes}`);

  // Manifest icons exist
  for (const icon of manifest.icons) {
    assert.ok(fs.existsSync(icon.src), `missing icon: ${icon.src}`);
  }

  // Every SW asset exists on disk, and every local import from src/app.js & src/shaders.js is cached
  for (const m of swSrc.matchAll(/['"]\.\/([^'"]+)['"]/g)) {
    assert.ok(fs.existsSync(m[1]), `missing SW asset: ./${m[1]}`);
  }
  const shadersSrc = fs.readFileSync('src/shaders.js', 'utf8');
  for (const src of [appSrc, shadersSrc]) {
    for (const m of src.matchAll(/from\s+['"]\.\/([^'"]+)['"]/g)) {
      assert.ok(swSrc.includes(`./src/${m[1]}`), `module ./src/${m[1]} missing from sw.js ASSETS`);
    }
  }
});
