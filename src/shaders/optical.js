// GLSL filter branches: OPTICAL
export const OPTICAL_GLSL = `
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

  // 65: Stained Glass (Voronoi mosaic cells with thick black lead seams)
  if (uFilter == 65) {
    float scale = 28.0;
    float aspect = uRes.x / max(uRes.y, 1.0);
    vec2 st = uv * vec2(aspect, 1.0) * scale;
    vec2 i_st = floor(st);
    vec2 f_st = fract(st);
    float d1 = 8.0, d2 = 8.0;
    vec2 bestCell = i_st;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 nb = vec2(float(x), float(y));
        vec2 pt = hash2(i_st + nb);
        vec2 diff = nb + pt - f_st;
        float d = dot(diff, diff);
        if (d < d1) {
          d2 = d1;
          d1 = d;
          bestCell = i_st + nb;
        } else if (d < d2) {
          d2 = d;
        }
      }
    }
    vec2 sampleUv = clamp(((bestCell + 0.5) / scale) / vec2(aspect, 1.0), 0.002, 0.998);
    vec3 cellCol = adjustSat(sCurve(sampleSrc(sampleUv), 0.35), 1.35);
    float border = sqrt(d2) - sqrt(d1);
    float lead = smoothstep(0.035, 0.09, border);
    float bevel = 0.88 + 0.22 * (1.0 - clamp(sqrt(d1), 0.0, 1.0));
    return mix(vec3(0.05, 0.05, 0.06), clamp(cellCol * bevel, 0.0, 1.0), lead);
  }

  // 66: Flooded Mirror (wet-marble reflection with fading water ripples)
  if (uFilter == 66) {
    float horizon = 0.52;
    if (uv.y >= horizon) return base;
    float dist = horizon - uv.y;
    float ripple = sin(dist * 160.0 + uTime * 1.6) * 0.012 * smoothstep(0.0, 0.35, dist)
                 + sin(uv.x * 24.0 + dist * 65.0 - uTime * 1.1) * 0.006 * dist;
    vec2 ruv = clamp(vec2(uv.x + ripple, horizon + dist * 0.95), 0.002, 0.998);
    vec3 refl = sampleSrc(ruv);
    float glint = 0.90 + 0.14 * sin(dist * 160.0 + uTime * 1.6);
    vec3 water = mix(refl * vec3(0.76, 0.82, 0.88), vec3(0.06, 0.09, 0.13), smoothstep(0.0, 0.55, dist) * 0.45);
    float seam = exp(-pow((uv.y - horizon) * 140.0, 2.0)) * 0.25;
    return clamp(water * glint + vec3(seam), 0.0, 1.0);
  }

  // 67: Moiré (dual rotated op-art interference gratings modulated by brightness)
  if (uFilter == 67) {
    float g = luma(base);
    vec2 p = px - uRes * 0.5;
    float a1 = 0.06;
    float a2 = -0.10;
    float freq = 0.42;
    float g1 = sin((p.x * cos(a1) - p.y * sin(a1)) * freq + g * 5.8);
    float g2 = sin((p.x * cos(a2) - p.y * sin(a2)) * (freq * 1.05));
    float moire = smoothstep(-0.25, 0.25, g1 * g2);
    vec3 inkM = mix(vec3(0.06, 0.07, 0.10), base * 0.35, 0.3);
    vec3 paperM = vec3(0.95, 0.945, 0.92);
    return mix(inkM, paperM, moire);
  }
`;
