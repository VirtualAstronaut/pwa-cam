// GLSL filter branches: WEIRD
export const WEIRD_GLSL = `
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

  // 68: Pixel Drift (bright highlights smear sideways into sleek painterly streaks)
  if (uFilter == 68) {
    vec3 acc = base;
    float total = 1.0;
    for (int i = 1; i <= 10; i++) {
      float fi = float(i);
      vec3 s = sampleSrc(clamp(uv - vec2(fi * 0.0085, 0.0), 0.002, 0.998));
      float sl = luma(s);
      float w = smoothstep(0.52, 0.92, sl) * (1.0 - fi / 12.0);
      acc += s * w;
      total += w;
    }
    return clamp(sCurve(acc / total, 0.26), 0.0, 1.0);
  }

  // 69: Databent 8x8 (corrupted JPEG-like block quantization with swapped chroma squares)
  if (uFilter == 69) {
    float g = luma(base);
    float bs = max(8.0, floor(minDim / 44.0));
    vec2 cell = floor(px / bs);
    vec2 cuv = (cell + 0.5) * bs / uRes;
    float r = hash(cell);
    vec2 shift = r > 0.80 ? vec2((hash(cell + 1.9) - 0.5) * 0.12, 0.0) : vec2(0.0);
    vec3 col = sampleSrc(clamp(cuv + shift, 0.002, 0.998));
    if (r > 0.58) col = floor(col * 3.99) / 3.0;
    if (r > 0.88) col = col.brg;
    return clamp(mix(vec3(g), col, 0.78), 0.0, 1.0);
  }
`;
