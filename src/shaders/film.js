// GLSL filter branches: FILM
export const FILM_GLSL = `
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
`;
