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
`;
