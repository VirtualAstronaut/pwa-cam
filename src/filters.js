// Single source of truth for all filters, categories, shader IDs, and still-capture error diffusion.
// GPU filters run at 60fps in WebGL2; error-diffusion filters run exact JS diffusion on still capture
// (preview uses a flicker-free ordered dither approximation).

export const CATEGORIES = [
  { id: 'bw', label: 'B&W' },
  { id: 'nothing', label: 'Nothing' },
  { id: 'iphone', label: 'iPhone' },
  { id: 'film', label: 'Film' },
  { id: 'digicam', label: 'Digicam' },
  { id: 'retro', label: 'Retro' },
  { id: 'optical', label: 'Optical' },
  { id: 'dither', label: 'Dither' },
  { id: 'weird', label: 'Weird' },
  { id: 'darkroom', label: 'Darkroom' },
  { id: 'sensor', label: 'Sensor' },
  { id: 'cinema', label: 'Cinema' },
];

export const FILTERS = [
  { id: 'normal', shaderId: 0, name: 'Normal', code: 'STD', cat: 'base' },

  // Monochrome / B&W
  { id: 'mono', shaderId: 1, name: 'Mono', code: 'MNO', cat: 'bw' },
  { id: 'noir', shaderId: 2, name: 'Noir', code: 'NOR', cat: 'bw' },
  { id: 'silvertone', shaderId: 3, name: 'Silvertone', code: 'SLV', cat: 'bw' },
  { id: 'bw-film', shaderId: 4, name: 'B&W Film', code: 'FLM', cat: 'bw' },
  { id: 'stark-bw', shaderId: 5, name: 'Stark B&W', code: 'STK', cat: 'bw' },
  { id: 'charcoal', shaderId: 56, name: 'Charcoal', code: 'CHR', cat: 'bw' },

  // Nothing-inspired
  { id: 'glyph-matrix', shaderId: 6, name: 'Glyph Matrix', code: 'GLY', cat: 'nothing' },
  { id: 'nothing-bw', shaderId: 7, name: 'Nothing B&W', code: 'NBW', cat: 'nothing' },
  { id: 'lenticular', shaderId: 8, name: 'Lenticular', code: 'LNT', cat: 'nothing' },

  // iPhone-inspired (classic + photographic styles + iPhone 7)
  { id: 'iphone-7', shaderId: 9, name: 'iPhone 7', code: 'IP7', cat: 'iphone' },
  { id: 'vivid', shaderId: 10, name: 'Vivid', code: 'VVD', cat: 'iphone' },
  { id: 'vivid-warm', shaderId: 11, name: 'Vivid Warm', code: 'VVW', cat: 'iphone' },
  { id: 'vivid-cool', shaderId: 12, name: 'Vivid Cool', code: 'VVC', cat: 'iphone' },
  { id: 'dramatic', shaderId: 13, name: 'Dramatic', code: 'DRM', cat: 'iphone' },
  { id: 'dramatic-warm', shaderId: 14, name: 'Dramatic Warm', code: 'DRW', cat: 'iphone' },
  { id: 'dramatic-cool', shaderId: 15, name: 'Dramatic Cool', code: 'DRC', cat: 'iphone' },
  { id: 'rich-contrast', shaderId: 16, name: 'Rich Contrast', code: 'RCH', cat: 'iphone' },
  { id: 'vibrant', shaderId: 17, name: 'Vibrant', code: 'VBR', cat: 'iphone' },
  { id: 'warm', shaderId: 18, name: 'Warm', code: 'WRM', cat: 'iphone' },
  { id: 'cool', shaderId: 19, name: 'Cool', code: 'COL', cat: 'iphone' },
  { id: 'cozy', shaderId: 20, name: 'Cozy', code: 'CZY', cat: 'iphone' },
  { id: 'bright', shaderId: 21, name: 'Bright', code: 'BRT', cat: 'iphone' },

  // Retro (renamed from Pixel to avoid confusion with Google Pixel phones)
  { id: 'mosaic', shaderId: 22, name: 'Mosaic', code: 'MOS', cat: 'retro' },
  { id: 'gameboy', shaderId: 23, name: 'Game Boy', code: 'DMG', cat: 'retro' },
  { id: 'crt', shaderId: 24, name: 'CRT', code: 'CRT', cat: 'retro' },
  { id: 'sepia-1910', shaderId: 49, name: 'Sepia 1910', code: 'SEP', cat: 'retro' },
  { id: 'nokia-3310', shaderId: 50, name: 'Nokia 3310', code: 'N33', cat: 'retro' },
  { id: 'thermal-receipt', shaderId: 51, name: 'Thermal Receipt', code: 'RCP', cat: 'retro' },
  { id: 'teletext', shaderId: 54, name: 'Teletext', code: 'TLX', cat: 'retro' },

  // Dither & Print
  { id: 'bayer-2', shaderId: 25, name: 'Bayer 2×2', code: 'BY2', cat: 'dither' },
  { id: 'bayer-4', shaderId: 26, name: 'Bayer 4×4', code: 'BY4', cat: 'dither' },
  { id: 'bayer-8', shaderId: 27, name: 'Bayer 8×8', code: 'BY8', cat: 'dither' },
  { id: 'halftone', shaderId: 28, name: 'Halftone', code: 'HTN', cat: 'dither' },
  { id: 'line-screen', shaderId: 29, name: 'Line Screen', code: 'LIN', cat: 'dither' },
  { id: 'cross-stitch', shaderId: 70, name: 'Cross-Stitch', code: 'XST', cat: 'dither' },
  { id: 'topographic-ink', shaderId: 71, name: 'Topographic Ink', code: 'TPO', cat: 'dither' },
  { id: 'atkinson', shaderId: 30, name: 'Atkinson', code: 'ATK', cat: 'dither', stillDither: 'atkinson' },
  { id: 'floyd-steinberg', shaderId: 31, name: 'Floyd-Steinberg', code: 'FLD', cat: 'dither', stillDither: 'floyd-steinberg' },
  // Film stocks
  { id: 'portra-400', shaderId: 32, name: 'Portra 400', code: 'P400', cat: 'film' },
  { id: 'disposable', shaderId: 33, name: 'Disposable', code: 'DSP', cat: 'film' },
  { id: 'gold-200', shaderId: 34, name: 'Gold 200', code: 'G200', cat: 'film' },

  // Digicam / Throwback
  { id: 'vhs', shaderId: 35, name: 'VHS', code: 'VHS', cat: 'digicam' },
  { id: 'ccd-2004', shaderId: 36, name: 'CCD 2004', code: 'CCD', cat: 'digicam' },
  { id: 'fade-2016', shaderId: 37, name: '2016 Fade', code: 'F16', cat: 'digicam' },

  // Optical & Editorial
  { id: 'pro-mist', shaderId: 38, name: 'Pro-Mist', code: 'MST', cat: 'optical' },
  { id: 'aerochrome', shaderId: 39, name: 'Aerochrome', code: 'AER', cat: 'optical' },
  { id: 'riso', shaderId: 40, name: 'Riso', code: 'RSO', cat: 'optical' },
  { id: 'cross-process', shaderId: 41, name: 'Cross Process', code: 'XPR', cat: 'optical' },
  { id: 'duotone', shaderId: 42, name: 'Duotone', code: 'DUO', cat: 'optical' },
  { id: 'anamorphic', shaderId: 52, name: 'Anamorphic', code: 'ANM', cat: 'optical' },
  { id: 'woodcut', shaderId: 53, name: 'Woodcut', code: 'WDC', cat: 'optical' },
  { id: 'stained-glass', shaderId: 65, name: 'Stained Glass', code: 'STG', cat: 'optical' },
  { id: 'flooded-mirror', shaderId: 66, name: 'Flooded Mirror', code: 'FMR', cat: 'optical' },
  { id: 'moire', shaderId: 67, name: 'Moiré', code: 'MOR', cat: 'optical' },

  // Weird / Experimental
  { id: 'glitch', shaderId: 43, name: 'Glitch', code: 'GLC', cat: 'weird' },
  { id: 'kaleidoscope', shaderId: 44, name: 'Kaleidoscope', code: 'KLD', cat: 'weird' },
  { id: 'liquid-glass', shaderId: 45, name: 'Liquid Glass', code: 'LIQ', cat: 'weird' },
  { id: 'fisheye', shaderId: 46, name: 'Fisheye', code: 'FSH', cat: 'weird' },
  { id: 'posterize-pop', shaderId: 47, name: 'Posterize Pop', code: 'POP', cat: 'weird' },
  { id: 'slit-smear', shaderId: 48, name: 'Slit Smear', code: 'SLM', cat: 'weird' },
  { id: 'blueprint', shaderId: 55, name: 'Blueprint', code: 'BLP', cat: 'weird' },
  { id: 'pixel-drift', shaderId: 68, name: 'Pixel Drift', code: 'PDR', cat: 'weird' },
  { id: 'databent-8x8', shaderId: 69, name: 'Databent 8×8', code: 'DB8', cat: 'weird' },

  // Darkroom
  { id: 'cyanotype', shaderId: 57, name: 'Cyanotype', code: 'CYN', cat: 'darkroom' },
  { id: 'daguerreotype', shaderId: 58, name: 'Daguerreotype', code: 'DAG', cat: 'darkroom' },

  // Sensor
  { id: 'night-vision', shaderId: 59, name: 'Night Vision', code: 'NVG', cat: 'sensor' },
  { id: 'thermal', shaderId: 60, name: 'Thermal', code: 'THM', cat: 'sensor' },
  { id: 'x-ray', shaderId: 61, name: 'X-Ray', code: 'XRY', cat: 'sensor' },

  // Cinema
  { id: 'wong-kar-wai', shaderId: 62, name: 'Wong Kar-wai', code: 'WKW', cat: 'cinema' },
  { id: 'matrix', shaderId: 63, name: 'Matrix', code: 'MTX', cat: 'cinema' },
  { id: 'wes-pastel', shaderId: 64, name: 'Wes Pastel', code: 'WES', cat: 'cinema' },
];

export const FILTER_BY_ID = new Map(FILTERS.map((f) => [f.id, f]));

/**
 * Exact 1-bit error diffusion for still captures.
 * Runs at crisp retro dot density, then scales nearest-neighbor into target canvas.
 */
export function applyErrorDiffusion(sourceCanvas, algo, strength) {
  if (strength <= 0.001) return sourceCanvas;

  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  // Cap working width so dots stay visible and diffusion finishes in <25ms on phones.
  const maxDim = 560;
  const scale = Math.min(1, maxDim / Math.max(w, h));
  const dw = Math.max(16, Math.round(w * scale));
  const dh = Math.max(16, Math.round(h * scale));

  const work = document.createElement('canvas');
  work.width = dw;
  work.height = dh;
  const wctx = work.getContext('2d', { willReadFrequently: true });
  wctx.drawImage(sourceCanvas, 0, 0, dw, dh);

  const img = wctx.getImageData(0, 0, dw, dh);
  const data = img.data;
  const buf = new Float32Array(dw * dh);

  for (let i = 0; i < dw * dh; i++) {
    const p = i * 4;
    const l = (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) / 255;
    // Slight contrast punch helps Atkinson & Floyd keep faces crisp.
    buf[i] = Math.min(1, Math.max(0, (l - 0.5) * 1.12 + 0.5));
  }

  for (let y = 0; y < dh; y++) {
    for (let x = 0; x < dw; x++) {
      const idx = y * dw + x;
      const oldVal = buf[idx];
      const newVal = oldVal >= 0.5 ? 1 : 0;
      const err = oldVal - newVal;
      buf[idx] = newVal;

      if (algo === 'atkinson') {
        // Bill Atkinson drops 2/8 of error for punchy, open highlights.
        const e = err / 8;
        if (x + 1 < dw) buf[idx + 1] += e;
        if (x + 2 < dw) buf[idx + 2] += e;
        if (y + 1 < dh) {
          if (x > 0) buf[idx + dw - 1] += e;
          buf[idx + dw] += e;
          if (x + 1 < dw) buf[idx + dw + 1] += e;
        }
        if (y + 2 < dh) buf[idx + dw * 2] += e;
      } else {
        // Floyd-Steinberg
        if (x + 1 < dw) buf[idx + 1] += err * (7 / 16);
        if (y + 1 < dh) {
          if (x > 0) buf[idx + dw - 1] += err * (3 / 16);
          buf[idx + dw] += err * (5 / 16);
          if (x + 1 < dw) buf[idx + dw + 1] += err * (1 / 16);
        }
      }
    }
  }

  for (let i = 0; i < dw * dh; i++) {
    const p = i * 4;
    const isWhite = buf[i] >= 0.5;
    // Off-white paper & deep ink reads richer than sterile #fff/#000.
    data[p] = isWhite ? 245 : 14;
    data[p + 1] = isWhite ? 244 : 14;
    data[p + 2] = isWhite ? 240 : 16;
    data[p + 3] = 255;
  }
  wctx.putImageData(img, 0, 0);

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d');
  octx.drawImage(sourceCanvas, 0, 0);
  octx.save();
  octx.globalAlpha = strength;
  octx.imageSmoothingEnabled = false;
  octx.drawImage(work, 0, 0, w, h);
  octx.restore();
  return out;
}
