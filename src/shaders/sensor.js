// GLSL filter branches: SENSOR
export const SENSOR_GLSL = `
  // 59: Night Vision (phosphor green intensifier tube + circular scope + static)
  if (uFilter == 59) {
    float g = luma(base);
    float t = pow(smoothstep(0.03, 0.92, g), 0.76);
    float noise = (hash(px * 1.13 + grainTick * 9.7) - 0.5) * 0.11;
    float scan = 0.88 + 0.12 * sin(px.y * 2.2);
    float r = length(centered * vec2(uRes.x / max(uRes.y, 1.0), 1.0));
    float scope = 1.0 - smoothstep(0.42, 0.56, r);
    vec3 nvg = mix(vec3(0.02, 0.09, 0.03), vec3(0.26, 1.0, 0.34), clamp(t + noise, 0.0, 1.0));
    nvg += vec3(0.18, 0.35, 0.16) * max(t - 0.78, 0.0);
    return clamp(nvg * scan * mix(0.06, 1.0, scope), 0.0, 1.0);
  }

  // 60: Thermal (FLIR infrared heat-map)
  if (uFilter == 60) {
    float g = luma(base);
    float t = smoothstep(0.05, 0.95, g);
    vec3 c = t < 0.25 ? mix(vec3(0.05, 0.02, 0.22), vec3(0.36, 0.05, 0.52), t / 0.25)
           : t < 0.50 ? mix(vec3(0.36, 0.05, 0.52), vec3(0.85, 0.14, 0.24), (t - 0.25) / 0.25)
           : t < 0.75 ? mix(vec3(0.85, 0.14, 0.24), vec3(1.0, 0.62, 0.04), (t - 0.50) / 0.25)
           :            mix(vec3(1.0, 0.62, 0.04), vec3(1.0, 0.98, 0.86), (t - 0.75) / 0.25);
    return clamp(c, 0.0, 1.0);
  }

  // 61: X-Ray (inverted cool cyan-slate radiograph)
  if (uFilter == 61) {
    float inv = smoothstep(0.06, 0.92, 1.0 - luma(base));
    vec3 bg = vec3(0.02, 0.05, 0.09);
    vec3 bone = vec3(0.76, 0.93, 1.0);
    vec3 c = mix(bg, bone, pow(inv, 1.18));
    c += vec3(0.08, 0.22, 0.30) * smoothstep(0.05, 0.18, sobel(uv, 1.2));
    return clamp(c * mix(0.78, 1.0, vig), 0.0, 1.0);
  }
`;
