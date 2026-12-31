// ---------- Shaders ----------

export const VERT_SRC = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

export const FRAG_SRC = `#version 300 es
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
    float shift = lens * 0.012;
    vec3 cR = sampleSrc(vec2(uv.x + shift * 1.18, uv.y));
    vec3 cG = sampleSrc(vec2(uv.x + shift * 0.36, uv.y));
    vec3 cB = sampleSrc(vec2(uv.x - shift * 0.78, uv.y));
    vec3 c = vec3(cR.r, cG.g, cB.b);
    float ridge = 0.84 + 0.26 * sin(ribPos * 3.14159);
    float groove = smoothstep(0.0, 0.13, ribPos) * smoothstep(1.0, 0.87, ribPos);
    c = sCurve(c, 0.40) * ridge * mix(0.70, 1.0, groove);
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

  // 22: Mosaic (chunky glass/ceramic tiles with grout lines & subtle bevel)
  if (uFilter == 22) {
    float bs = max(6.0, floor(mix(4.0, minDim / 26.0, max(uStrength, 0.2))));
    vec2 cell = floor(px / bs);
    vec2 puv = (cell + 0.5) * bs / uRes;
    vec3 tile = sampleSrc(puv);
    // Tiny per-tile tonal variation so adjacent tiles pop like hand-set mosaic.
    float jitter = (hash(cell) - 0.5) * 0.08;
    tile = clamp(adjustSat(sCurve(tile, 0.28), 1.12) + jitter, 0.0, 1.0);
    vec2 f = fract(px / bs);
    float grout = smoothstep(0.06, 0.11, f.x) * smoothstep(0.06, 0.11, f.y)
                * smoothstep(0.94, 0.89, f.x) * smoothstep(0.94, 0.89, f.y);
    float bevel = 1.0 + (f.x < 0.22 || f.y > 0.78 ? 0.10 : 0.0)
                      - (f.x > 0.78 || f.y < 0.22 ? 0.12 : 0.0);
    vec3 mortar = vec3(0.09, 0.09, 0.10);
    return mix(mortar, clamp(tile * bevel, 0.0, 1.0), grout);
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

  // 32: Portra 400 (warm creamy skin, soft contrast, muted olive greens, fine grain)
  if (uFilter == 32) {
    vec3 c = mix(vec3(0.032, 0.029, 0.026), base, 0.93);
    c = sCurve(c, 0.24);
    c = pow(max(c, 0.0), vec3(0.96));
    float g = luma(c);
    // Warm creamy highlights, subtle soft olive/amber shadow bias.
    c *= mix(vec3(0.99, 1.01, 0.96), vec3(1.06, 1.02, 0.93), smoothstep(0.15, 0.85, g));
    // Soften overly harsh digital greens slightly toward olive.
    float greenMask = max(c.g - max(c.r, c.b), 0.0);
    c.r += greenMask * 0.20;
    c.b -= greenMask * 0.08;
    c = adjustSat(c, 0.92);
    return clamp(c + vec3(grain * 0.026), 0.0, 1.0);
  }

  // 33: Disposable (plastic lens softness, drugstore cast, vignette, edge light leak)
  if (uFilter == 33) {
    float edge = smoothstep(0.18, 0.72, length(centered));
    vec2 softOff = vec2(1.4 / uRes.x, 1.4 / uRes.y) * (0.4 + edge * 1.4);
    vec3 soft = (
      sampleSrc(uv + vec2(softOff.x, 0.0)) +
      sampleSrc(uv - vec2(softOff.x, 0.0)) +
      sampleSrc(uv + vec2(0.0, softOff.y)) +
      sampleSrc(uv - vec2(0.0, softOff.y))
    ) * 0.25;
    vec3 c = mix(base, soft, 0.22 + edge * 0.35);
    c = adjustContrast(c, 1.10);
    c = adjustSat(c, 1.18);
    // Slight green-yellow drugstore shadows + warm highs.
    c *= mix(vec3(0.95, 1.03, 0.92), vec3(1.05, 1.01, 0.91), luma(c));
    // Warm amber-red light leak hugging left edge.
    float leak = smoothstep(0.32, 0.0, uv.x) * (0.55 + 0.45 * sin(uv.y * 4.2 + 0.6));
    c += vec3(0.38, 0.14, 0.03) * leak * 0.75;
    c += grain * 0.055;
    return clamp(c * mix(0.68, 1.0, vig), 0.0, 1.0);
  }

  // 34: Gold 200 (sunny golden-yellow Kodak warmth, lively mids)
  if (uFilter == 34) {
    vec3 c = sCurve(base, 0.36);
    c = pow(max(c, 0.0), vec3(0.97));
    float g = luma(c);
    c *= mix(vec3(1.01, 0.98, 0.92), vec3(1.10, 1.03, 0.86), smoothstep(0.10, 0.88, g));
    c = adjustSat(c, 1.14);
    c += max(c - 0.80, 0.0) * vec3(0.15, 0.11, 0.03);
    return clamp(c + vec3(grain * 0.030), 0.0, 1.0);
  }

  // 35: VHS (horizontal chroma smear, subtle tape wobble, scanlines, noise)
  if (uFilter == 35) {
    float band = floor(uv.y * 140.0);
    float jitter = (hash(vec2(band, grainTick)) - 0.5) * 0.0022;
    float wave = sin(uv.y * 9.0 + uTime * 2.2) * 0.0012;
    vec2 vuv = vec2(uv.x + jitter + wave, uv.y);
    float smear = 0.0055;
    float r = sampleSrc(vuv + vec2(smear, 0.0)).r;
    float g = sampleSrc(vuv).g;
    float b = sampleSrc(vuv - vec2(smear * 1.15, 0.0)).b;
    vec3 c = vec3(r, g, b);
    // Soften horizontal detail like low-bandwidth tape.
    vec3 blurH = (sampleSrc(vuv + vec2(0.003, 0.0)) + sampleSrc(vuv - vec2(0.003, 0.0))) * 0.5;
    c = mix(c, blurH, 0.35);
    c = mix(vec3(0.055, 0.050, 0.068), c, 0.90);
    c = adjustSat(c, 0.88);
    float scan = 0.90 + 0.10 * sin(px.y * 1.9);
    float staticLine = step(0.996, hash(vec2(floor(uv.y * 220.0), grainTick)));
    c = c * scan + grain * 0.048 + staticLine * 0.18;
    return clamp(c, 0.0, 1.0);
  }

  // 36: CCD 2004 (early compact digicam: cool shadows, hot flash highs, crisp digital noise)
  if (uFilter == 36) {
    vec2 off = vec2(1.0 / uRes.x, 1.0 / uRes.y);
    vec3 blur = (
      sampleSrc(uv + vec2(off.x, 0.0)) +
      sampleSrc(uv - vec2(off.x, 0.0)) +
      sampleSrc(uv + vec2(0.0, off.y)) +
      sampleSrc(uv - vec2(0.0, off.y))
    ) * 0.25;
    // Slight crispy digital oversharpening.
    vec3 c = clamp(base + (base - blur) * 0.45, 0.0, 1.0);
    float g = luma(c);
    // Cool-blue shadows, hot blown-out flash highlights.
    c *= mix(vec3(0.91, 0.98, 1.09), vec3(1.06, 1.03, 0.96), smoothstep(0.25, 0.82, g));
    c = adjustContrast(c, 1.15);
    c = clamp((c - 0.02) * 1.12, 0.0, 1.0);
    c = adjustSat(c, 0.96);
    float shMask = 1.0 - smoothstep(0.05, 0.55, g);
    vec3 rgbNoise = vec3(
      hash(px + grainTick * 7.3) - 0.5,
      hash(px + grainTick * 13.1 + 2.7) - 0.5,
      hash(px + grainTick * 17.9 + 5.1) - 0.5
    );
    c += rgbNoise * 0.032 * (0.35 + 0.65 * shMask);
    return clamp(c * mix(0.86, 1.0, vig), 0.0, 1.0);
  }

  // 37: 2016 Fade (matte lifted blacks, warm-pink highlights, VSCO contrast)
  if (uFilter == 37) {
    vec3 c = sCurve(base, 0.50);
    c = mix(vec3(0.085, 0.072, 0.080), c, 0.84);
    float g = luma(c);
    c *= mix(vec3(0.96, 0.95, 1.04), vec3(1.07, 0.99, 0.98), smoothstep(0.20, 0.85, g));
    c = adjustSat(c, 0.86);
    return clamp(c + vec3(grain * 0.028), 0.0, 1.0);
  }

  // 38: Pro-Mist (Black Pro-Mist / Glimmerglass highlight diffusion, compact 8-tap bloom)
  if (uFilter == 38) {
    vec2 t = 4.2 / uRes;
    vec3 bloom = (
      sampleSrc(uv + vec2(t.x, 0.0)) +
      sampleSrc(uv - vec2(t.x, 0.0)) +
      sampleSrc(uv + vec2(0.0, t.y)) +
      sampleSrc(uv - vec2(0.0, t.y)) +
      sampleSrc(uv + vec2(t.x, t.y) * 0.72) +
      sampleSrc(uv + vec2(-t.x, t.y) * 0.72) +
      sampleSrc(uv + vec2(t.x, -t.y) * 0.72) +
      sampleSrc(uv + vec2(-t.x, -t.y) * 0.72)
    ) / 8.0;
    vec3 highGlow = max(bloom - 0.52, 0.0) * 1.15;
    vec3 c = mix(base, bloom, 0.14);
    c = 1.0 - (1.0 - c) * (1.0 - highGlow * vec3(1.02, 0.98, 0.92));
    c = mix(vec3(0.028, 0.028, 0.032), c, 0.95);
    return clamp(c, 0.0, 1.0);
  }

  // 39: Aerochrome (Kodak Infrared: greens shift crimson/rose, skies deepen slate-blue)
  if (uFilter == 39) {
    float g = luma(base);
    float greenDom = clamp((base.g - max(base.r, base.b) * 0.86) * 3.0, 0.0, 1.0);
    float skyDom = clamp((base.b - base.r * 0.95) * 2.2, 0.0, 1.0);
    vec3 foliage = mix(vec3(0.38, 0.05, 0.12), vec3(0.95, 0.24, 0.34), smoothstep(0.08, 0.85, g));
    vec3 c = mix(base, foliage, greenDom * 0.92);
    // Deep moody cyan-indigo skies.
    c = mix(c, vec3(c.r * 0.45, c.g * 0.65, c.b * 0.85) * 0.85, skyDom * 0.65);
    c = sCurve(c, 0.38);
    c = adjustSat(c, 1.18);
    return clamp(c + vec3(grain * 0.030), 0.0, 1.0);
  }

  // 40: Riso (two-ink Risograph offset print: coral + federal blue on warm paper)
  if (uFilter == 40) {
    vec2 shift = vec2(2.6 / uRes.x, -1.8 / uRes.y);
    vec3 cA = sampleSrc(uv + shift);
    vec3 cB = sampleSrc(uv - shift);
    vec3 paperCol = vec3(0.96, 0.945, 0.90);
    vec3 inkCoral = vec3(0.91, 0.30, 0.34);
    vec3 inkBlue = vec3(0.11, 0.29, 0.54);
    // Map warm/red energy to coral plate, cool/shadow density to blue plate.
    float plateCoral = clamp((cA.r * 0.72 + (1.0 - cA.b) * 0.28) * 1.18 - 0.12, 0.0, 1.0);
    float plateBlue = clamp((1.0 - luma(cB)) * 1.25 - 0.06, 0.0, 1.0);
    // Quantize slightly with subtle organic paper tooth grain.
    float tooth = hash(floor(px / 1.5)) * 0.20 - 0.10;
    plateCoral = clamp(plateCoral + tooth, 0.0, 1.0);
    plateBlue = clamp(plateBlue + tooth, 0.0, 1.0);
    vec3 col = paperCol;
    col = mix(col, col * mix(vec3(1.0), inkCoral, 0.86), plateCoral * 0.85);
    col = mix(col, col * mix(vec3(1.0), inkBlue, 0.92), plateBlue * 0.88);
    return clamp(col, 0.0, 1.0);
  }

  // 41: Cross Process (vintage slide film: teal/green shadows + warm yellow-magenta highs)
  if (uFilter == 41) {
    vec3 c = sCurve(base, 0.60);
    float g = luma(c);
    vec3 sh = vec3(0.84, 1.04, 1.08);
    vec3 hi = vec3(1.12, 1.04, 0.80);
    c *= mix(sh, hi, smoothstep(0.18, 0.82, g));
    c.r = pow(max(c.r, 0.0), 0.95);
    c.b = mix(0.06, c.b, 0.88);
    c = adjustSat(c, 1.22);
    return clamp(c + vec3(grain * 0.025), 0.0, 1.0);
  }

  // 42: Duotone (bold editorial oxblood shadows -> warm bone highlights)
  if (uFilter == 42) {
    float g = luma(base);
    g = smoothstep(0.06, 0.92, g);
    vec3 dark = vec3(0.165, 0.047, 0.071);
    vec3 light = vec3(0.953, 0.918, 0.847);
    return clamp(mix(dark, light, g) + vec3(grain * 0.020), 0.0, 1.0);
  }

  // 43: Glitch (horizontal block slice tears + RGB channel split + scanline flicker)
  if (uFilter == 43) {
    float gt = floor(uTime * 10.0);
    float band = floor(uv.y * 26.0);
    float rnd = hash(vec2(band, gt));
    float slice = (rnd > 0.72) ? (hash(vec2(band, gt + 3.1)) - 0.5) * 0.14 : 0.0;
    float fineBand = floor(uv.y * 120.0);
    float micro = (hash(vec2(fineBand, gt + 9.4)) > 0.90) ? (hash(vec2(fineBand, gt)) - 0.5) * 0.06 : 0.0;
    vec2 guv = vec2(fract(uv.x + slice + micro), uv.y);
    float split = 0.008 + (rnd > 0.82 ? 0.014 : 0.0);
    vec3 c = vec3(
      sampleSrc(vec2(fract(guv.x + split), guv.y)).r,
      sampleSrc(guv).g,
      sampleSrc(vec2(fract(guv.x - split), guv.y)).b
    );
    float scan = 0.90 + 0.10 * sin(px.y * 2.1);
    return clamp(c * scan + grain * 0.035, 0.0, 1.0);
  }

  // 44: Kaleidoscope (6-way radial mirror symmetry)
  if (uFilter == 44) {
    vec2 p = (uv - 0.5) * vec2(uRes.x / max(uRes.y, 1.0), 1.0);
    float r = length(p);
    float a = atan(p.y, p.x);
    float seg = 6.2831853 / 6.0;
    a = abs(mod(a + seg * 0.5, seg) - seg * 0.5);
    vec2 kp = vec2(cos(a), sin(a)) * r * 0.88;
    vec2 kuv = clamp(kp / vec2(uRes.x / max(uRes.y, 1.0), 1.0) + 0.5, 0.002, 0.998);
    // Slight mirror bounce avoids hard edge clamping when zooming corners.
    kuv = abs(mod(kuv, 2.0) - 1.0);
    kuv = 1.0 - kuv;
    vec3 c = sampleSrc(kuv);
    return clamp(adjustSat(sCurve(c, 0.25), 1.12), 0.0, 1.0);
  }

  // 45: Liquid Glass (wavy multi-sine glass refraction + subtle chromatic sheen)
  if (uFilter == 45) {
    float wx = sin(uv.y * 18.0 + uTime * 1.4) * 0.016 + sin(uv.x * 9.0 - uTime * 0.9) * 0.008;
    float wy = cos(uv.x * 16.0 - uTime * 1.2) * 0.016 + cos(uv.y * 11.0 + uTime * 0.8) * 0.007;
    vec2 wuv = clamp(uv + vec2(wx, wy), 0.002, 0.998);
    vec2 disp = vec2(wx, wy) * 0.45;
    vec3 c = vec3(
      sampleSrc(clamp(wuv + disp, 0.002, 0.998)).r,
      sampleSrc(wuv).g,
      sampleSrc(clamp(wuv - disp, 0.002, 0.998)).b
    );
    float sheen = smoothstep(0.015, 0.024, abs(wx + wy)) * 0.08;
    return clamp(c + vec3(sheen), 0.0, 1.0);
  }

  // 46: Fisheye (aggressive ultra-wide convex barrel peephole distortion)
  if (uFilter == 46) {
    vec2 p = (uv - 0.5) * 2.0;
    float aspect = uRes.x / max(uRes.y, 1.0);
    p.x *= aspect;
    float r = length(p);
    float maxR = min(aspect, 1.0) * 1.04;
    if (r > maxR) return vec3(0.02);
    float nr = r / maxR;
    // Barrel curvature maps wide outer rays inward.
    float warped = pow(nr, 1.75) * 0.92;
    vec2 dir = r > 0.0001 ? p / r : vec2(0.0);
    vec2 fuv = (dir * warped * maxR) / vec2(aspect, 1.0) * 0.5 + 0.5;
    vec2 ca = dir * 0.008 * nr * nr;
    vec3 c = vec3(
      sampleSrc(clamp(fuv + ca, 0.002, 0.998)).r,
      sampleSrc(clamp(fuv, 0.002, 0.998)).g,
      sampleSrc(clamp(fuv - ca, 0.002, 0.998)).b
    );
    float rim = 1.0 - smoothstep(0.86, 1.0, nr);
    return clamp(c * rim, 0.0, 1.0);
  }

  // 47: Posterize Pop (bold 4-level silkscreen bands + crisp ink outlines)
  if (uFilter == 47) {
    vec3 c = adjustSat(sCurve(base, 0.45), 1.48);
    // 4 flat screenprint tone levels per channel.
    vec3 pop = floor(c * 3.99) / 3.0;
    vec2 t = 1.5 / uRes;
    float gx = luma(sampleSrc(uv + vec2(t.x, 0.0))) - luma(sampleSrc(uv - vec2(t.x, 0.0)));
    float gy = luma(sampleSrc(uv + vec2(0.0, t.y))) - luma(sampleSrc(uv - vec2(0.0, t.y)));
    float edge = smoothstep(0.11, 0.24, length(vec2(gx, gy)));
    return mix(pop, vec3(0.06, 0.05, 0.07), edge);
  }

  // 48: Slit Smear (flatbed scanner drag streak past center slit)
  if (uFilter == 48) {
    float slit = 0.50;
    float dist = max(0.0, uv.x - slit);
    float sx = uv.x <= slit ? uv.x : slit + dist * 0.03;
    float wave = sin(uv.y * 14.0 + uTime * 0.8) * 0.004 * smoothstep(0.0, 0.45, dist);
    vec2 suv = vec2(clamp(sx + wave, 0.002, 0.998), uv.y);
    float split = dist * 0.012;
    vec3 c = vec3(
      sampleSrc(vec2(clamp(suv.x + split, 0.002, 0.998), suv.y)).r,
      sampleSrc(suv).g,
      sampleSrc(vec2(clamp(suv.x - split, 0.002, 0.998), suv.y)).b
    );
    // Subtle dark seam mark right on the scan slit.
    float seam = exp(-pow((uv.x - slit) * 140.0, 2.0)) * 0.14;
    return clamp(c * (1.0 - seam) + grain * 0.024, 0.0, 1.0);
  }

  // 49: Sepia 1910 (archival albumen silver-gelatin print)
  if (uFilter == 49) {
    float g = dot(base, vec3(0.32, 0.54, 0.14));
    g = sCurve(vec3(g), 0.46).r;
    g = mix(0.055, 0.94, g);
    vec3 dark = vec3(0.16, 0.10, 0.06);
    vec3 light = vec3(0.95, 0.88, 0.74);
    vec3 c = mix(dark, light, g);
    c += grain * 0.052;
    return clamp(c * mix(0.62, 1.0, vig), 0.0, 1.0);
  }

  // 50: Nokia 3310 (iconic low-res yellow-green 1-bit pixel LCD)
  if (uFilter == 50) {
    float bs = max(4.0, floor(minDim / 64.0));
    vec2 cell = floor(px / bs);
    vec2 puv = (cell + 0.5) * bs / uRes;
    float g = smoothstep(0.12, 0.86, luma(sampleSrc(puv)));
    float d = (bayer2(cell) - 0.5) * 0.28;
    float on = step(g + d, 0.50);
    vec2 f = fract(px / bs);
    float gap = step(0.13, f.x) * step(0.13, f.y);
    vec3 bg = vec3(0.60, 0.70, 0.06);
    vec3 inkPx = vec3(0.12, 0.18, 0.04);
    return mix(bg * 0.94, mix(bg, inkPx, on), gap);
  }

  // 51: Thermal Receipt (faded grocery-printer paper with roller bands & ink grain)
  if (uFilter == 51) {
    float bs = max(1.0, floor(minDim / 240.0));
    vec2 pcell = floor(px / bs);
    vec2 puv = (pcell + 0.5) * bs / uRes;
    float g = smoothstep(0.08, 0.90, luma(sampleSrc(puv)));
    float t = bayer4(pcell);
    float rollBand = 0.93 + 0.07 * sin(uv.y * 190.0 + hash(vec2(floor(uv.y * 90.0), 1.7)));
    float streak = 1.0 - step(0.96, hash(vec2(floor(uv.x * 80.0), 3.1))) * 0.22;
    float paperNoise = (hash(pcell * 1.37) - 0.5) * 0.05;
    vec3 paperCol = vec3(0.945, 0.938, 0.915) * rollBand + paperNoise;
    vec3 inkCol = vec3(0.19, 0.20, 0.22) * (1.0 + paperNoise);
    float printed = step(g, t) * streak;
    return clamp(mix(paperCol, inkCol, printed * 0.90), 0.0, 1.0);
  }

  // 52: Anamorphic (cinema contrast + horizontal blue flare streak across bright lights)
  if (uFilter == 52) {
    vec3 c = sCurve(base, 0.42);
    float g = luma(c);
    // Subtle teal-shadow / warm-highlight cinema grade.
    c *= mix(vec3(0.90, 1.01, 1.08), vec3(1.06, 1.01, 0.93), smoothstep(0.20, 0.85, g));
    c = adjustSat(c, 1.04);
    // Compact 7-tap wide horizontal blue flare streak triggered by bright spots.
    float streak = 0.0;
    for (int i = -3; i <= 3; i++) {
      float ox = float(i) * 0.022;
      vec3 s = sampleSrc(clamp(uv + vec2(ox, 0.0), 0.002, 0.998));
      float w = 1.0 - abs(float(i)) / 4.0;
      streak += max(luma(s) - 0.72, 0.0) * w;
    }
    c += vec3(0.16, 0.46, 0.98) * streak * 0.42;
    // Soft oval anamorphic vignette.
    float oval = 1.0 - dot(centered * vec2(0.85, 1.15), centered * vec2(0.85, 1.15)) * 0.95;
    return clamp(c * mix(0.76, 1.0, oval) + grain * 0.018, 0.0, 1.0);
  }

  // 53: Woodcut (carved relief-print lines + crisp Sobel ink contours)
  if (uFilter == 53) {
    float g = smoothstep(0.06, 0.94, luma(base));
    vec2 t = 1.35 / uRes;
    float gx = luma(sampleSrc(uv + vec2(t.x, 0.0))) - luma(sampleSrc(uv - vec2(t.x, 0.0)));
    float gy = luma(sampleSrc(uv + vec2(0.0, t.y))) - luma(sampleSrc(uv - vec2(0.0, t.y)));
    float edge = smoothstep(0.08, 0.22, length(vec2(gx, gy)));
    // Slight wavy horizontal chisel marks whose width follows darkness.
    float carveFreq = max(4.0, floor(minDim / 96.0));
    float wave = sin(px.x * 0.09 + g * 3.0) * 0.45;
    float band = abs(fract((px.y + wave) / carveFreq) - 0.5);
    float groove = step(band, (1.0 - g) * 0.48);
    // Secondary cross-cut in deepest shadows.
    float band2 = abs(fract((px.x * 0.7 + px.y * 0.7) / (carveFreq * 1.1)) - 0.5);
    float crossCut = step(band2, max(0.0, (0.34 - g)) * 1.15);
    float inkMask = clamp(max(max(groove, crossCut), edge), 0.0, 1.0);
    vec3 ivory = vec3(0.95, 0.925, 0.865);
    vec3 inkWood = vec3(0.085, 0.075, 0.07);
    return mix(ivory, inkWood, inkMask);
  }

  // 54: Teletext (chunky 8-color broadcast TV palette + hard scanlines)
  if (uFilter == 54) {
    float bh = max(4.0, floor(minDim / 68.0));
    float bw = bh * 1.25;
    vec2 cell = floor(vec2(px.x / bw, px.y / bh));
    vec2 puv = vec2((cell.x + 0.5) * bw, (cell.y + 0.5) * bh) / uRes;
    vec3 c = adjustSat(sampleSrc(puv), 1.35);
    float d = (bayer2(cell) - 0.5) * 0.28;
    // Quantize each RGB channel to 0 or 1 -> iconic 8-color broadcast palette.
    c = step(0.50, clamp(c + d, 0.0, 1.0));
    float scan = 0.82 + 0.18 * sin(px.y * 1.9);
    // Faint horizontal broadcast phosphor bleed.
    c = mix(c, adjustSat(sampleSrc(puv), 1.1), 0.08);
    return clamp(c * scan, 0.0, 1.0);
  }

  // 55: Blueprint (technical white/cyan Sobel wireframe on Prussian navy + drafting grid)
  if (uFilter == 55) {
    vec2 t = 1.4 / uRes;
    float gx = luma(sampleSrc(uv + vec2(t.x, 0.0))) - luma(sampleSrc(uv - vec2(t.x, 0.0)));
    float gy = luma(sampleSrc(uv + vec2(0.0, t.y))) - luma(sampleSrc(uv - vec2(0.0, t.y)));
    float edge = smoothstep(0.055, 0.20, length(vec2(gx, gy)));
    float g = smoothstep(0.10, 0.90, luma(base));
    // Subtle drafting grid lines.
    float stepPx = max(24.0, floor(minDim / 14.0));
    vec2 gridF = abs(fract(px / stepPx) - 0.5);
    float gridMinor = 1.0 - smoothstep(0.46, 0.495, max(gridF.x, gridF.y));
    vec2 majF = abs(fract(px / (stepPx * 4.0)) - 0.5);
    float gridMajor = 1.0 - smoothstep(0.48, 0.498, max(majF.x, majF.y));
    vec3 navy = mix(vec3(0.04, 0.14, 0.31), vec3(0.07, 0.25, 0.49), g * 0.65);
    vec3 lineCol = vec3(0.84, 0.95, 1.0);
    vec3 c = navy + lineCol * (gridMinor * 0.08 + gridMajor * 0.14);
    c = mix(c, lineCol, edge * 0.95);
    return clamp(c, 0.0, 1.0);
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

export function computeCrop(srcW, srcH, dstW, dstH, zoom = 1.0) {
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
