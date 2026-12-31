# pwa-cam

Fast, zero-dependency WebGL2 camera PWA with a minimal B&W grid UI (light/dark) and a tactile realistic camera body mode.

Live: https://virtualastronaut.github.io/pwa-cam/

## Features

- **WebGL2 GPU pipeline** for live 60fps filters, plus exact **JS error diffusion** on shutter capture for Atkinson and Floyd-Steinberg (no shimmering noise in the viewfinder).
- **32 filters across 5 groups** with a single **Strength** slider:
  - **B&W:** Mono, Noir, Silvertone, B&W Film, Stark B&W
  - **Nothing:** Glyph Matrix (dot-matrix portrait look), Nothing B&W, Lenticular
  - **iPhone:** iPhone 7 (2016 look), Vivid, Vivid Warm, Vivid Cool, Dramatic, Dramatic Warm, Dramatic Cool, Rich Contrast, Vibrant, Warm, Cool, Cozy, Bright
  - **Retro:** Mosaic, Game Boy, CRT
  - **Dither:** Bayer 2×2, Bayer 4×4, Bayer 8×8, Halftone, Line Screen, Atkinson\*, Floyd-Steinberg\*
- **Camera controls:** Starts on **rear camera**, front/rear switch, mirror toggle, steady-viewfinder aspect-ratio zoom (`4:3`, `1:1`, `16:9`), **Portrait / Landscape** layout toggle, photo shutter, **non-blocking batch save (ZIP export)** or instant download, video recording (`MediaRecorder`), and an offline **IndexedDB gallery**.
- **Two UI modes (`···` menu):** Minimalist grid (Light/Dark) and Realistic Camera Body, plus **Strength** slider and **Batch / Instant** save mode.
- **Shortcuts:** `Space` photo · `R` record · `M` mirror · `Esc` close modal.
- **No webcam?** Use **Open Photo** when camera access is blocked or unavailable.

## Run locally

```sh
npx serve .
```

## Notes

- Static HTML/CSS/JS — no build step, deployed directly to GitHub Pages.
- Camera access requires HTTPS (GitHub Pages) or `localhost`.
- Video recording falls back cleanly between WebM (VP9/VP8) and MP4 depending on browser support.
