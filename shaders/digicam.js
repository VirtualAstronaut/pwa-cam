// GLSL filter branches: DIGICAM
export const DIGICAM_GLSL = `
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
`;
