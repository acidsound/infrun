# infrun — WebXR Sunset Trail Runner

**Live Demo:** https://acidsound.github.io/infrun/

A zero-build WebXR, Desktop, and Mobile procedural trail-running experience inspired by **Happy Run VR**, featuring photorealistic PBR golden-hour nature, real-time depth-aware Tilt-Shift + Tyndall sunbeams, a motion-captured pacer runner, mobile accelerometer pace tracking, and a 10-theme procedural Chillout / Synthwave / Future Bass Web Audio engine.

## Graphics settings and verification
Open **Graphics** in the lower right before or during a run. Desktop defaults to High; touch defaults to Medium. For a fixed comparison, open `?quality=high&adaptive=0`; try **1** for Spruce Forest and **5** for Cliffside Gorge. No installation or rebuild is required. In VR the scene budget is capped at Medium and the headset renders directly in stereo.

- [Graphics changes, reproducible checks and before/after images (한국어)](docs/GRAPHICS_VALIDATION.md)
- [345 techniques: implemented, substituted or excluded (한국어)](docs/GRAPHICS_TECHNIQUES.md)

## Features
- **Cinematic Opening & One-Tap Start**: Gentle low-angle trail framing that blends smoothly into 1st-person running and wakes up Web Audio with a soft low-pass fade-in as soon as you start running or reach jogging pace (`>= 8.0 km/h`).
- **Mobile Accelerometer Running & Portrait Mode**: Detects vertical stride impulses and cadence from `DeviceMotionEvent` regardless of phone holding tilt (walking → jogging → running), with portrait-mode lock and toggleable **Swipe** vs **Sensor** camera look while naturally re-centering toward the pacer.
- **WebXR 6DoF Jog-in-Place & Wrist Watch HUD**: Detects vertical HMD bounce cadence and attaches a gaze-activated smartwatch HUD (`km/h`, `km`, zone, music theme) to the left XR controller (with a gaze-down ground stats fallback for controller-free headsets).
- **Infinite Procedural 3D Spline Trail**: Rolling hills, winding curves, carved single-track dirt trail with longitudinal runner tracks, exposed 3D tree roots, open clearings, large rocky outcrops, V-formation migratory birds, and pastel poppies & wildflowers across six connected biomes (Spruce Forest, Sunset Ridge, Moss Creek, Boulder Barrens, Cliffside Gorge and Sunlit Meadow).
- **Photorealistic PBR & Filmic Post-Processing**: Procedural normal/roughness/alpha PBR textures, PMREM sky environment lighting, `PCFSoftShadowMap` shadows, distance-aware depth-occluded Tyndall sunbeams, soft optical bloom, Scheimpflug Tilt-Shift bokeh, vignette, and light film grain.
- **Animated Pacer Guide**: A local `assets/models/pacer_runner.glb` plays a trimmed run cycle, passing swiftly at the start and maintaining a natural distant silhouette lead.
- **10-Theme Procedural Audio & Snapshot Share Card**: 10 Major-key Chillout, Synthwave, and Future Bass themes (~2 minutes each with DJ filter crossfades, LFO wobble supersaws, uplifting leads, stereo ping-pong delay, TR-909 kick, and electric bass), independent layered running footsteps, custom MP3/GLB drag-and-drop support, and one-tap 4:5 (`1080×1350`) run snapshot cards via Web Share API / PNG download.

## Controls
- **Desktop**: `W` / `↑` (`+ Shift` sprint) Run · `Space` Jog tap · `R` Auto-Run (2×) · `Drag` / `A` `D` / `←` `→` Look & Steer ·  `1`–`6` Warp to Zone · `N` Next Music Theme (`1/10`–`10/10`)
- **Mobile**: Portrait-only HUD icons for Auto-Run, Motion Run (accelerometer), Look Mode (Swipe ↔ Sensor), Sound, Music, Next Theme, Custom Audio Upload, 4:5 Snapshot Share, and WebXR VR
- **Drag & Drop**: Drop `.mp3`/`.wav`/`.ogg`/`.m4a` for custom music or `.glb`/`.gltf` for a custom pacer model.

## Documentation
- For full architecture, subsystem contracts, debugging globals (`window.__INFRUN_DEBUG__`), design invariants, and pitfall notes, see [HANDOVER.md](HANDOVER.md) and [.agent/PROJECT_CONTEXT.md](.agent/PROJECT_CONTEXT.md).
