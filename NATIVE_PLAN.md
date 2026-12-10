# 桜町 native iPad app — plan (Swift + Metal, hardware ray tracing on M-series)

User: iPad with **M5**, **no Mac**. Build in the cloud with **GitHub Actions** (macOS runner), output an
**unsigned .ipa**, user installs with **Sideloadly** (Windows, own Apple ID; free ID = re-sign every 7 days).
User must connect GitHub in claude.ai settings and create a repo (asked them; not done yet when this was written).
Check with `mcp__claude-code-remote__list_repos` / `add_repo` (push access) before pushing.

## Architecture
1. **Bake** (here, Linux): run the web game in headless Chrome (local/index.html via tools/srv.sh),
   then `tools/bake.py` calls `window.__bake()` (src/14_bake.js, only in the bake build) which serialises:
   - every static mesh (merged BANK meshes, terrain, foliage, wires, island, lanterns, forest instances…)
     → `Sakura/Assets/world.bin` (+ `world.json` manifest: meshes, materials, textures, lights, routes…)
   - textures → PNG files in `Sakura/Assets/tex/`
   - collision: COLL boxes/circles, SURF height grids, terrain height grid (1 m) → in world.bin
   - gameplay data: INTER, STAMPS, BENCHES, routes (people/cars), SHOPFRONTS, HANAMI_SHEETS, LIGHTS, train/crossing
   - people / car / bird / koi geometries
2. **App** (`ios/`): SwiftUI shell + MTKView renderer.
   - Renderer: forward HDR (rgba16f) + depth + motion vectors; materials = small set of MSL shaders ported from the
     GLSL patches (standard+anime terminator, foliage wind/translucency/alpha test, ground splat, window/sign emission,
     water (river/sea), sky, Fuji, people limb animation, koi, nobori, birds, grass, petals).
   - Lighting: sun/moon + hemisphere ambient from the TOD palette (port `samplePalette`, `sunAt`), night point lights.
   - **Ray tracing** (if `device.supportsRaytracing`): one TLAS over static BLAS (+ dynamic instances for
     cars/people/train), shadow rays to the sun with alpha-tested foliage (intersection function using per-primitive
     UV data), RT ambient occlusion, RT reflections on water. Fallback: cascaded shadow map + no AO + sky reflection.
   - Post: bloom, god rays, tone map (Khronos neutral), anime grade, vignette; **MetalFX temporal** upscale when
     available; 120 Hz (`preferredFramesPerSecond = 120`).
   - Gameplay: touch stick + drag look, collision from baked data, time of day synced to clock, stamps, train,
     crossing, people & traffic (ported from 12b/12c), birds/koi.
   - Audio: AVAudioEngine; loops pre-rendered from the web synth (OfflineAudioContext in headless Chrome) + one-shots.
3. **CI** (`.github/workflows/ios.yml`): xcodegen (project.yml) → xcodebuild for simulator (+ screenshot run with
   `-autotest` launch arg, upload PNGs) and for device with `CODE_SIGNING_ALLOWED=NO` → zip Payload → `.ipa` artifact.

## Status
- [ ] bake script + assets
- [ ] Xcode project skeleton (xcodegen) + workflow
- [ ] renderer core, materials, sky, water, post
- [ ] RT shadows/AO/reflections, MetalFX
- [ ] player/collision/touch UI, TOD, stamps
- [ ] people, traffic, birds, koi, audio
