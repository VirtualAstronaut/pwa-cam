# pwa-cam

Fast, zero-dependency WebGL2 camera PWA with a minimal B&W grid UI (light/dark) and a tactile realistic camera body mode.

Live: https://virtualastronaut.github.io/pwa-cam/

## Features

- **WebGL2 GPU pipeline** for live 60fps filters, plus exact **JS error diffusion** on shutter capture for Atkinson and Floyd-Steinberg (no shimmering noise in the viewfinder).
- **72 filters across 12 categories** (plus `Normal`) on a two-tier stacked linear selector with momentum scrolling and a single **Strength** slider in `···`:
  - **B&W:** Mono, Noir, Silvertone, B&W Film, Stark B&W, Charcoal
  - **Nothing:** Glyph Matrix (dot-matrix portrait look), Nothing B&W, Lenticular
  - **iPhone:** iPhone 7 (2016 look), Vivid, Vivid Warm, Vivid Cool, Dramatic, Dramatic Warm, Dramatic Cool, Rich Contrast, Vibrant, Warm, Cool, Cozy, Bright
  - **Film:** Portra 400, Disposable, Gold 200
  - **Digicam:** VHS, CCD 2004, 2016 Fade
  - **Retro:** Mosaic, Game Boy, CRT, Sepia 1910, Nokia 3310, Thermal Receipt, Teletext
  - **Optical:** Pro-Mist, Aerochrome, Riso, Cross Process, Duotone, Anamorphic, Woodcut, Stained Glass, Flooded Mirror, Moiré
  - **Dither:** Bayer 2×2, Bayer 4×4, Bayer 8×8, Halftone, Line Screen, Cross-Stitch, Topographic Ink, Atkinson\*, Floyd-Steinberg\*
  - **Weird:** Glitch, Kaleidoscope, Liquid Glass, Fisheye, Posterize Pop, Slit Smear, Blueprint, Pixel Drift, Databent 8×8
  - **Darkroom:** Cyanotype, Daguerreotype
  - **Sensor:** Night Vision, Thermal, X-Ray
  - **Cinema:** Wong Kar-wai, Matrix, Wes Pastel
- **Camera controls:** Starts on **rear camera**, front/rear switch, mirror toggle, steady-viewfinder aspect-ratio zoom (`4:3`, `1:1`, `16:9`), **Portrait / Landscape** layout toggle, photo shutter, **non-blocking batch save (ZIP export)** or instant download, video recording (`MediaRecorder`), and an offline **IndexedDB gallery**.
- **Two UI modes (`···` menu):** Minimalist grid (Light/Dark) and Realistic Camera Body, plus **Strength** slider and **Batch / Instant** save mode.
- **Shortcuts:** `Space` photo · `R` record · `M` mirror · `Esc` close modal.
- **No webcam?** Use **Open Photo** when camera access is blocked or unavailable.

## Run locally

```sh
npx serve .
```

## Tests

```sh
node --test
```

## Notes

- Static HTML/CSS/JS — no build step, deployed directly to GitHub Pages.
- Camera access requires HTTPS (GitHub Pages) or `localhost`.
- Video recording falls back cleanly between WebM (VP9/VP8) and MP4 depending on browser support.

## License

[GNU General Public License v3.0](./LICENSE) (`GPL-3.0-or-later`). Copyright (C) 2026–2027 Sujal Abhani. Derivative works and redistributed copies must also be open source under GPLv3.
