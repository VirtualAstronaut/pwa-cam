// GLSL filter branches: DARKROOM
export const DARKROOM_GLSL = `
  // 57: Cyanotype (1840s Prussian blue sunprint)
  if (uFilter == 57) {
    float g = luma(base);
    float t = smoothstep(0.06, 0.92, g);
    vec3 prussian = vec3(0.04, 0.12, 0.28);
    vec3 mid = vec3(0.14, 0.36, 0.62);
    vec3 paper = vec3(0.95, 0.96, 0.94);
    vec3 c = t < 0.5 ? mix(prussian, mid, t * 2.0) : mix(mid, paper, (t - 0.5) * 2.0);
    c += grain * 0.035;
    return clamp(c * mix(0.84, 1.0, vig), 0.0, 1.0);
  }

  // 58: Daguerreotype (tarnished mirror-silver plate + oval rim)
  if (uFilter == 58) {
    float g = luma(base);
    float t = smoothstep(0.05, 0.95, g);
    vec3 dark = vec3(0.10, 0.10, 0.115);
    vec3 plate = vec3(0.88, 0.87, 0.83);
    vec3 c = mix(dark, plate, pow(t, 0.88));
    float oval = length(centered * vec2(1.08, 0.95));
    float tarnish = smoothstep(0.32, 0.68, oval);
    vec3 patina = vec3(0.46, 0.36, 0.24) * 0.55;
    c = mix(c, c * 0.55 + patina * 0.45, tarnish * 0.72);
    c += grain * 0.05;
    return clamp(c * (1.0 - smoothstep(0.46, 0.76, oval) * 0.65), 0.0, 1.0);
  }
`;
