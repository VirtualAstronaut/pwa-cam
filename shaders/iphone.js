// GLSL filter branches: IPHONE
export const IPHONE_GLSL = `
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
`;
