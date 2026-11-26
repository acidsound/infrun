# infrun — WebXR Sunset Trail Runner

A zero-build WebXR & Desktop procedural trail-running experience inspired by **Happy Run VR**, featuring photorealistic PBR golden-hour nature, real-time depth-aware Tilt-Shift + Tyndall sunbeams, a motion-captured pacer runner, and a 10-theme procedural Chillout / Synthwave / Future Bass Web Audio engine.

## Features
- **WebXR 6DoF HMD Jog-in-Place Locomotion**: Detects vertical head oscillation cadence and steers smoothly along the horizontal forward axis with a soft trail corridor guide, plus a gaze-down-only VR ground stats ring.
- **Infinite Procedural 3D Spline Trail**: Rolling hills, winding curves, carved single-track dirt trail with longitudinal runner tracks, exposed 3D tree roots, open clearings, large rocky outcrops, V-formation migratory birds, and pastel poppies & wildflowers across 3 seamless biomes (`Spruce Forest`, `Sunset Ridge`, `Moss Creek`).
- **Photorealistic PBR & Filmic Post-Processing**: Procedural normal/roughness/alpha PBR textures, PMREM sky environment lighting, `PCFSoftShadowMap` shadows, distance-aware depth-occluded Tyndall sunbeams, soft optical bloom, Scheimpflug Tilt-Shift bokeh, vignette, and light film grain.
- **Motion-Captured Pacer Guide**: `Michelle.glb` + `Xbot.glb` retargeted via `SkeletonUtils.retargetClip`, passing swiftly at the start and maintaining a natural distant silhouette lead.
- **10-Theme Procedural Audio & Independent Footsteps**: 10 Major-key Chillout, Synthwave, and Future Bass themes (~2 minutes each with DJ filter crossfades, LFO wobble supersaws, uplifting leads, stereo ping-pong delay, TR-909 kick, and electric bass), independent layered running footsteps, and custom MP3/GLB drag-and-drop support.

## Controls
- `W` / `↑` (+ `Shift` sprint): Run
- `Space`: Rhythmic jog-in-place tap
- `R` / `Auto` button: 2× speed Auto-Run with free camera look & smooth pacer re-centering
- `Drag` / `A` `D` / `←` `→`: Look / Steer
- `1`–`3`: Jump to `Spruce Forest`, `Sunset Ridge`, `Moss Creek`
- `N` / Theme button: Next music theme (`1/10`–`10/10`)
- Drag & drop `.mp3`/`.wav`/`.ogg` for custom music or `.glb` for a custom pacer model.
