// GLSL filter branches: RETRO
export const RETRO_GLSL = `
  // 22: Mosaic (chunky glass/ceramic tiles with grout lines & subtle bevel)
  if (uFilter == 22) {
    float bs = max(6.0, floor(mix(4.0, minDim / 26.0, max(uStrength, 0.2))));
    vec2 cell = floor(px / bs);
    vec2 puv = (cell + 0.5) * bs / uRes;
    vec3 tile = sampleSrc(puv);
    // Tiny per-tile tonal variation so adjacent tiles pop like hand-set mosaic.
    float jitter = (hash(cell) - 0.5) * 0.08;
    tile = clamp(adjustSat(sCurve(tile, 0.28), 1.12) + jitter, 0.0, 1.0);
    vec2 f = fract(px / bs);
    float grout = smoothstep(0.06, 0.11, f.x) * smoothstep(0.06, 0.11, f.y)
                * smoothstep(0.94, 0.89, f.x) * smoothstep(0.94, 0.89, f.y);
    float bevel = 1.0 + (f.x < 0.22 || f.y > 0.78 ? 0.10 : 0.0)
                      - (f.x > 0.78 || f.y < 0.22 ? 0.12 : 0.0);
    vec3 mortar = vec3(0.09, 0.09, 0.10);
    return mix(mortar, clamp(tile * bevel, 0.0, 1.0), grout);
  }

  // 23: Game Boy (DMG-01 4-shade LCD)
  if (uFilter == 23) {
    float bs = max(3.0, floor(minDim / 96.0));
    vec2 cell = floor(px / bs);
    vec2 puv = (cell + 0.5) * bs / uRes;
    float g = luma(sampleSrc(puv));
    g = smoothstep(0.05, 0.95, g);
    float d = (bayer2(cell) - 0.5) * 0.22;
    vec3 col = gameboyPalette(clamp(g + d, 0.0, 1.0));
    // Faint DMG pixel grid spacing.
    vec2 f = fract(px / bs);
    float grid = step(0.10, f.x) * step(0.10, f.y);
    return col * mix(0.88, 1.0, grid);
  }

  // 24: CRT Scanlines
  if (uFilter == 24) {
    float warp = dot(centered, centered) * 0.09;
    vec2 cuv = centered * (1.0 + warp) + 0.5;
    if (cuv.x < 0.0 || cuv.x > 1.0 || cuv.y < 0.0 || cuv.y > 1.0) return vec3(0.02);
    vec2 ca = vec2(0.0022, 0.0);
    vec3 c = vec3(
      sampleSrc(cuv + ca).r,
      sampleSrc(cuv).g,
      sampleSrc(cuv - ca).b
    );
    float scan = 0.78 + 0.22 * sin(px.y * 1.65);
    float triad = mod(floor(px.x), 3.0);
    vec3 mask = triad < 1.0 ? vec3(1.06, 0.94, 0.94)
              : triad < 2.0 ? vec3(0.94, 1.06, 0.94)
              :               vec3(0.94, 0.94, 1.06);
    c = c * scan * mask * 1.08;
    return clamp(c * mix(0.68, 1.0, vig), 0.0, 1.0);
  }

  // 49: Sepia 1910 (archival albumen silver-gelatin print)
  if (uFilter == 49) {
    float g = dot(base, vec3(0.32, 0.54, 0.14));
    g = sCurve(vec3(g), 0.46).r;
    g = mix(0.055, 0.94, g);
    vec3 dark = vec3(0.16, 0.10, 0.06);
    vec3 light = vec3(0.95, 0.88, 0.74);
    vec3 c = mix(dark, light, g);
    c += grain * 0.052;
    return clamp(c * mix(0.62, 1.0, vig), 0.0, 1.0);
  }

  // 50: Nokia 3310 (iconic low-res yellow-green 1-bit pixel LCD)
  if (uFilter == 50) {
    float bs = max(4.0, floor(minDim / 64.0));
    vec2 cell = floor(px / bs);
    vec2 puv = (cell + 0.5) * bs / uRes;
    float g = smoothstep(0.12, 0.86, luma(sampleSrc(puv)));
    float d = (bayer2(cell) - 0.5) * 0.28;
    float on = step(g + d, 0.50);
    vec2 f = fract(px / bs);
    float gap = step(0.13, f.x) * step(0.13, f.y);
    vec3 bg = vec3(0.60, 0.70, 0.06);
    vec3 inkPx = vec3(0.12, 0.18, 0.04);
    return mix(bg * 0.94, mix(bg, inkPx, on), gap);
  }

  // 51: Thermal Receipt (faded grocery-printer paper with roller bands & ink grain)
  if (uFilter == 51) {
    float bs = max(1.0, floor(minDim / 240.0));
    vec2 pcell = floor(px / bs);
    vec2 puv = (pcell + 0.5) * bs / uRes;
    float g = smoothstep(0.08, 0.90, luma(sampleSrc(puv)));
    float t = bayer4(pcell);
    float rollBand = 0.93 + 0.07 * sin(uv.y * 190.0 + hash(vec2(floor(uv.y * 90.0), 1.7)));
    float streak = 1.0 - step(0.96, hash(vec2(floor(uv.x * 80.0), 3.1))) * 0.22;
    float paperNoise = (hash(pcell * 1.37) - 0.5) * 0.05;
    vec3 paperCol = vec3(0.945, 0.938, 0.915) * rollBand + paperNoise;
    vec3 inkCol = vec3(0.19, 0.20, 0.22) * (1.0 + paperNoise);
    float printed = step(g, t) * streak;
    return clamp(mix(paperCol, inkCol, printed * 0.90), 0.0, 1.0);
  }

  // 54: Teletext (chunky 8-color broadcast TV palette + hard scanlines)
  if (uFilter == 54) {
    float bh = max(4.0, floor(minDim / 68.0));
    float bw = bh * 1.25;
    vec2 cell = floor(vec2(px.x / bw, px.y / bh));
    vec2 puv = vec2((cell.x + 0.5) * bw, (cell.y + 0.5) * bh) / uRes;
    vec3 c = adjustSat(sampleSrc(puv), 1.35);
    float d = (bayer2(cell) - 0.5) * 0.28;
    // Quantize each RGB channel to 0 or 1 -> iconic 8-color broadcast palette.
    c = step(0.50, clamp(c + d, 0.0, 1.0));
    float scan = 0.82 + 0.18 * sin(px.y * 1.9);
    // Faint horizontal broadcast phosphor bleed.
    c = mix(c, adjustSat(sampleSrc(puv), 1.1), 0.08);
    return clamp(c * scan, 0.0, 1.0);
  }
`;
