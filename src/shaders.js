// Assembles per-category GLSL filter files into one fast WebGL2 shader program.
import { BW_GLSL } from './shaders/bw.js';
import { NOTHING_GLSL } from './shaders/nothing.js';
import { IPHONE_GLSL } from './shaders/iphone.js';
import { RETRO_GLSL } from './shaders/retro.js';
import { DITHER_GLSL } from './shaders/dither.js';
import { FILM_GLSL } from './shaders/film.js';
import { DIGICAM_GLSL } from './shaders/digicam.js';
import { OPTICAL_GLSL } from './shaders/optical.js';
import { WEIRD_GLSL } from './shaders/weird.js';
import { DARKROOM_GLSL } from './shaders/darkroom.js';
import { SENSOR_GLSL } from './shaders/sensor.js';
import { CINEMA_GLSL } from './shaders/cinema.js';

// ---------- Shaders ----------

export const VERT_SRC = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

export const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uRes;
uniform vec2 uSrcRes;
uniform vec4 uCrop;      // (offsetX, offsetY, scaleX, scaleY)
uniform int uFilter;
uniform float uStrength;
uniform float uMirror;
uniform float uExposure;
uniform float uTime;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec2 hash2(vec2 p) {
  return vec2(hash(p), hash(p + vec2(37.2, 17.5)));
}

vec2 toSrcUv(vec2 uv) {
  if (uMirror > 0.5) uv.x = 1.0 - uv.x;
  return clamp(uCrop.xy + uv * uCrop.zw, 0.0005, 0.9995);
}

vec3 sampleSrc(vec2 uv) {
  return texture(uTex, toSrcUv(uv)).rgb;
}

float sobel(vec2 uv, float scale) {
  vec2 t = scale / uRes;
  float gx = luma(sampleSrc(uv + vec2(t.x, 0.0))) - luma(sampleSrc(uv - vec2(t.x, 0.0)));
  float gy = luma(sampleSrc(uv + vec2(0.0, t.y))) - luma(sampleSrc(uv - vec2(0.0, t.y)));
  return length(vec2(gx, gy));
}

vec3 adjustSat(vec3 c, float s) {
  float g = luma(c);
  return clamp(mix(vec3(g), c, s), 0.0, 1.0);
}

vec3 adjustContrast(vec3 c, float k) {
  return clamp((c - 0.5) * k + 0.5, 0.0, 1.0);
}

vec3 sCurve(vec3 c, float amt) {
  vec3 s = c * c * (3.0 - 2.0 * c);
  return mix(c, s, amt);
}

// Exact recursive Bayer matrices (no dynamic array indexing on mobile GPUs).
float bayer2(vec2 a) {
  a = floor(a);
  return fract(a.x * 0.5 + a.y * a.y * 0.75);
}
float bayer4(vec2 a) {
  return bayer2(0.5 * a) * 0.25 + bayer2(a);
}
float bayer8(vec2 a) {
  return bayer4(0.5 * a) * 0.25 + bayer2(a);
}

vec3 gameboyPalette(float v) {
  if (v < 0.25) return vec3(0.059, 0.220, 0.059);
  if (v < 0.50) return vec3(0.188, 0.384, 0.188);
  if (v < 0.75) return vec3(0.545, 0.675, 0.059);
  return vec3(0.608, 0.737, 0.059);
}

vec3 applyFilter(vec3 base, vec2 uv, vec2 px) {
  float minDim = min(uRes.x, uRes.y);
  float grainTick = floor(uTime * 12.0);
  float grain = (hash(px + grainTick * 17.3) - 0.5);
  vec2 centered = uv - 0.5;
  float vig = 1.0 - dot(centered, centered) * 0.85;

  // 0: Normal
  if (uFilter == 0) return base;


${BW_GLSL}
${NOTHING_GLSL}
${IPHONE_GLSL}
${RETRO_GLSL}
${DITHER_GLSL}
${FILM_GLSL}
${DIGICAM_GLSL}
${OPTICAL_GLSL}
${WEIRD_GLSL}
${DARKROOM_GLSL}
${SENSOR_GLSL}
${CINEMA_GLSL}

  return base;
}

void main() {
  vec2 srcUv = toSrcUv(vUv);
  vec3 base = clamp(texture(uTex, srcUv).rgb * exp2(uExposure * 0.65), 0.0, 1.0);
  vec3 filtered = applyFilter(base, vUv, gl_FragCoord.xy);
  // Pixelate already incorporates strength in block size; still crossfade smoothly at low values.
  vec3 outCol = mix(base, filtered, uStrength);
  fragColor = vec4(outCol, 1.0);
}
`;

export function computeCrop(srcW, srcH, dstW, dstH, zoom = 1.0) {
  const srcA = srcW / srcH;
  const dstA = dstW / dstH;
  let sx = 1, sy = 1;
  if (srcA > dstA) {
    sx = dstA / srcA;
  } else {
    sy = srcA / dstA;
  }
  sx /= zoom;
  sy /= zoom;
  return [(1 - sx) * 0.5, (1 - sy) * 0.5, sx, sy];
}
