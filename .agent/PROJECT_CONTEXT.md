# infrun — Agent Project Context

> Auto-loaded session bootstrap for **infrun** (`WebXR Sunset Trail Runner`). For complete subsystem specifications, data contracts, and pitfall history, read [HANDOVER.md](../HANDOVER.md).

## Identity & Hosting
- **Architecture**: Zero-build pure ES modules (`three@0.164.1` via `<script type="importmap">` in `index.html`; no bundler or `package.json`).
- **Repository**: `https://github.com/acidsound/infrun` (`main` branch)
- **Live GitHub Pages**: `https://acidsound.github.io/infrun/`

## Local Run & Verification
- **Serve locally**: `python3 -m http.server 8080` → `http://localhost:8080/?t=<bump>` (bump query param to bypass browser ES module caching).
- **Syntax check (required after JS edits)**:
  ```bash
  for f in $(find src -name "*.js"); do node --check "$f" || exit 1; done && echo "ALL SYNTAX OK"
  ```
- **Runtime debug handle**: `window.__INFRUN_DEBUG__` exposes `s`, `speed`, `pacerState`, `pacerLead`, `pacerLoaded`, `pacerBounds`, `zoneName`, `autoFollow`, `mobileMotionEnabled`, `lookMode`, and `warpToZone(0|1|2)`.

## Directory Map
- `index.html`, `og-image.jpg`: Importmap, Open Graph/Twitter cards, portrait-only lock (`#portrait-overlay`), cinematic opening (`#opening-overlay`), 9-icon mobile HUD (`#hud`), stats & toast.
- `src/config.js`, `src/main.js`: `CONFIG` constants, renderer/scene/lights, `START_S = 36` warm-up, auto music fade-in (`speed >= 2.2 m/s` or Auto-Run), WebXR session, drag-and-drop audio/GLB, main loop.
- `src/shaders/`: `SharedUniforms.js`, `PhysicalSunsetSky.js` (720m dome + PMREM), `AtmosphereParticles.js`.
- `src/materials/`: `PBRTextureFactory.js` (Canvas 2D + Sobel normal generation), `PBRMaterials.js` (matte PBR + longitudinal trail track decals + foliage wind/SSS).
- `src/post/TiltShiftPostProcess.js`: Single-pass depth-aware 12-tap Tilt-Shift, 6-tap bloom, 12-step depth-occluded Tyndall beams, sky-aware ACES tone mapping (bypassed during WebXR stereo).
- `src/world/`: `TrailSpline.js` (infinite Catmull-Rom 3D spline + 3 biomes), `TerrainChunkManager.js`, `FoliageManager.js` (including 6-color pastel wildflowers & clearings), `LandmarksManager.js`, `MigratoryBirds.js`.
- `src/entities/`: `PacerCharacter.js` (`Michelle.glb` + `Xbot.glb` retargeted via `SkeletonUtils.retargetClip`), `PacerAI.js`.
- `src/xr/`: `LocomotionController.js` (cinematic opening, WebXR 6DoF bounce, mobile `DeviceMotion` walk/run cadence, `'swipe'`/`'sensor'` look toggle, forward-only pacer gaze restoration), `VRGlanceHUD.js` (left-wrist watch UI on `cameraRig` controller + floor glance fallback).
- `src/audio/SoundscapeEngine.js`: 10 Major-key diatonic themes (56 bars ≈ 2 min each, DJ filter crossfades, stereo ping-pong delay) + independent `footstepBus` & `natureBus`.
- `src/ui/ShareCardGenerator.js`: Synchronous post-render `1080×1350` 4:5 snapshot card with Web Share API / PNG download.

## Non-Negotiable Invariants
1. Keep the zero-build CDN importmap architecture.
2. Preserve matte PBR (`roughness >= 0.86`, `metalness = 0.0`), blue upper sky exposure (`0.88`), silhouette-safe Tyndall air-depth masking, and bloom/SSS clamps.
3. Start inside terrain (`START_S = 36`), only auto-center gaze on pacer when ahead (`forwardDot > 2.0`), use `.toNonIndexed()` before `mergeGeometries`, and keep `(a, b, d, b, e, d)` `+Y` winding.
4. Keep explicit per-chord diatonic `pad`/`arp`/`lead` arrays in `THEMES` (zero dissonance).
5. Functional UI copy only (no fictional slogans/brands), and **never** commit home-directory or absolute personal filesystem paths (always use workspace-relative paths).
