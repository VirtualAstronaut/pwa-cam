// GLSL filter branches: BW
export const BW_GLSL = `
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
`;
