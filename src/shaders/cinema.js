// GLSL filter branches: CINEMA
export const CINEMA_GLSL = `
  // 62: Wong Kar-wai (moody tungsten green-teal shadows + saturated amber-red glow)
  if (uFilter == 62) {
    float g = luma(base);
    vec3 c = sCurve(base, 0.45);
    c *= mix(vec3(0.84, 1.06, 0.96), vec3(1.16, 0.96, 0.80), smoothstep(0.22, 0.82, g));
    c = adjustSat(c, 1.24);
    vec3 bloom = sampleSrc(clamp(uv + vec2(2.5 / uRes.x, 0.0), 0.002, 0.998));
    c += max(bloom - 0.64, 0.0) * vec3(0.32, 0.14, 0.04);
    return clamp(c * mix(0.76, 1.0, vig) + grain * 0.035, 0.0, 1.0);
  }

  // 63: Matrix (deep emerald midtone push + sharp contrast)
  if (uFilter == 63) {
    vec3 c = sCurve(base, 0.58);
    c = pow(max(c, 0.0), vec3(1.08));
    c = mix(vec3(luma(c)), c, 0.42);
    c *= vec3(0.68, 1.18, 0.74);
    return clamp(c * mix(0.82, 1.0, vig), 0.0, 1.0);
  }

  // 64: Wes Pastel (airy lifted peach/cream/mint palette)
  if (uFilter == 64) {
    float g = luma(base);
    vec3 c = pow(max(base, 0.0), vec3(0.84));
    c = mix(vec3(0.11, 0.095, 0.088), c, 0.88);
    c *= mix(vec3(0.96, 1.03, 1.01), vec3(1.08, 1.01, 0.92), smoothstep(0.18, 0.85, g));
    c = adjustSat(c, 1.06);
    return clamp(c, 0.0, 1.0);
  }
`;
