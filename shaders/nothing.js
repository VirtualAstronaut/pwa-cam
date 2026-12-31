// GLSL filter branches: NOTHING
export const NOTHING_GLSL = `
  // 6: Nothing Glyph Matrix (circular dot-matrix portrait display)
  if (uFilter == 6) {
    float cells = 52.0;
    float cellSize = max(4.0, floor(minDim / cells));
    vec2 cellIdx = floor(px / cellSize);
    vec2 cellUv = (cellIdx + 0.5) * cellSize / uRes;
    vec3 sc = sampleSrc(cellUv);
    float g = dot(sc, vec3(0.33, 0.56, 0.11));
    g = smoothstep(0.08, 0.92, g);
    // 6 discrete LED brightness steps like Glyph Matrix hardware.
    float q = floor(g * 6.0 + 0.35) / 6.0;
    vec2 local = fract(px / cellSize) - 0.5;
    float d = length(local);
    float rad = mix(0.14, 0.43, pow(q, 0.65));
    float dotMask = 1.0 - smoothstep(rad - 0.07, rad + 0.07, d);
    // Subtle dark bezel ring between LED dots.
    float led = mix(0.03, mix(0.16, 1.0, q), dotMask * step(0.06, q));
    return vec3(led * 0.98, led * 0.98, led);
  }

  // 7: Nothing B&W (analog contrast + subtle punch)
  if (uFilter == 7) {
    float g = dot(base, vec3(0.34, 0.56, 0.10));
    g = sCurve(vec3(g), 0.85).r;
    g = mix(0.025, 0.98, g);
    g = pow(max(g, 0.0), 1.06);
    g += grain * 0.055;
    return vec3(clamp(g * mix(0.90, 1.0, vig), 0.0, 1.0));
  }

  // 8: Lenticular (vertical optical-shift ribbed print)
  if (uFilter == 8) {
    float ribs = max(48.0, floor(uRes.x / 7.0));
    float ribPos = fract(uv.x * ribs);
    float lens = (ribPos - 0.5) * 2.0;
    float shift = lens * 0.012;
    vec3 cR = sampleSrc(vec2(uv.x + shift * 1.18, uv.y));
    vec3 cG = sampleSrc(vec2(uv.x + shift * 0.36, uv.y));
    vec3 cB = sampleSrc(vec2(uv.x - shift * 0.78, uv.y));
    vec3 c = vec3(cR.r, cG.g, cB.b);
    float ridge = 0.84 + 0.26 * sin(ribPos * 3.14159);
    float groove = smoothstep(0.0, 0.13, ribPos) * smoothstep(1.0, 0.87, ribPos);
    c = sCurve(c, 0.40) * ridge * mix(0.70, 1.0, groove);
    return clamp(c, 0.0, 1.0);
  }
`;
