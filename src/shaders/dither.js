// GLSL filter branches: DITHER
export const DITHER_GLSL = `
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

  // 70: Cross-Stitch (diagonal X embroidery threads on woven linen cloth)
  if (uFilter == 70) {
    float cell = max(8.0, floor(minDim / 52.0));
    vec2 cid = floor(px / cell);
    vec2 f = fract(px / cell) - 0.5;
    vec3 thread = adjustSat(sCurve(sampleSrc((cid + 0.5) * cell / uRes), 0.3), 1.25);
    float weave = 0.93 + 0.07 * (sin(px.x * 1.4) * sin(px.y * 1.4));
    vec3 linen = vec3(0.92, 0.89, 0.82) * weave;
    float d1 = abs(f.x - f.y);
    float d2 = abs(f.x + f.y);
    float mask1 = (1.0 - smoothstep(0.08, 0.16, d1)) * step(abs(f.x), 0.42) * step(abs(f.y), 0.42);
    float mask2 = (1.0 - smoothstep(0.08, 0.16, d2)) * step(abs(f.x), 0.42) * step(abs(f.y), 0.42);
    float shade1 = 0.86 + 0.22 * (1.0 - d1 * 5.0);
    float shade2 = 0.98 + 0.22 * (1.0 - d2 * 5.0);
    vec3 col = mix(linen, clamp(thread * shade1, 0.0, 1.0), mask1);
    col = mix(col, clamp(thread * shade2, 0.0, 1.0), mask2);
    return clamp(col, 0.0, 1.0);
  }

  // 71: Topographic Ink (crisp white paper with thin elevation contour lines)
  if (uFilter == 71) {
    float g = luma(base);
    vec2 t = 2.0 / uRes;
    float sg = (
      luma(sampleSrc(uv + vec2(t.x, 0.0))) + luma(sampleSrc(uv - vec2(t.x, 0.0))) +
      luma(sampleSrc(uv + vec2(0.0, t.y))) + luma(sampleSrc(uv - vec2(0.0, t.y))) + g
    ) * 0.2;
    float minor = 1.0 - smoothstep(0.025, 0.085, abs(fract(sg * 10.0) - 0.5));
    float major = 1.0 - smoothstep(0.035, 0.095, abs(fract(sg * 3.0) - 0.5));
    vec3 paperT = vec3(0.96, 0.95, 0.92);
    vec3 inkT = vec3(0.11, 0.12, 0.14);
    return mix(paperT, inkT, max(minor * 0.55, major * 0.92));
  }
`;
