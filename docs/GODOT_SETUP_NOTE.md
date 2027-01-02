# Godot 4.8 Setup & Development Note

We switched **The Deductible Detective** from Electron/Three.js to **Godot 4.8 + Jolt Physics** (`godot/`) for native PC performance (including integrated GPUs like Intel UHD 630), real physics, threaded open-world streaming, and easy `.exe` sharing with friends. The legacy Three.js project in `src/` remains intact as a reference & world exporter.

---

## 1. Quick Start on Another PC

1. **Install Godot 4.8 Standard (64-bit)** (NOT the `.NET` build) from [godotengine.org/download](https://godotengine.org/download/) and extract the zip anywhere (e.g. `C:\Tools\Godot\`).
2. **Clone / pull the repo**:
   ```powershell
   git pull origin main
   ```
3. **First-time headless import** (builds the local `godot/.godot/` cache — takes ~15s):
   ```powershell
   & "C:\PATH\TO\Godot_v4.8-stable_win64_console.exe" --headless --path ".\godot" --import --quit
   ```
4. **Run the game directly**:
   ```powershell
   & "C:\PATH\TO\Godot_v4.8-stable_win64.exe" --path ".\godot"
   ```
   *(Or open Godot → **Import** → select `godot/project.godot` → press **F5** to play.)*

> **Renderer note:** `godot/project.godot` uses **`GL Compatibility`** so laptops and integrated GPUs run smoothly. Switch to `forward_plus` only on a discrete Vulkan GPU.

---

## 2. Project Layout (`godot/`)

| File / Folder | Purpose |
| --- | --- |
| `scenes/main.tscn` | Main scene (`WorldEnvironment`, `SunLight`, `Camera3D`, `game_world.gd`) |
| `scenes/chunks/` | `world_base.scn` + **27** compressed binary `.scn` `64 m` district chunks (`7.78 MB` total) + `manifest.json` |
| `assets/models/` | All rigged Blender GLBs (`detective`, `claimant`, `npcs/*`, `cars/*`, `vehicles/helicopter`, `buildings/harbor_tower`, `train`, `world_city`) |
| `scripts/game_world.gd` | Main loop, GTA 360° free-look camera, FPP/TPP switching, RMB aiming, interactions |
| `scripts/player_controller.gd` | Jolt `CharacterBody3D`, auto curb/stair step-up (`0.44 m`), Mixamo `BoneAttachment3D` pistol, procedural `SkeletonModifier3D` lean/bank/look-at/breathing |
| `scripts/car_controller.gd` | 4-wheel raycast suspension, tight chamfered 20-pt `ConvexPolygonShape3D` hulls, zero-gap wheel grounding, contact shadows, drift/exhaust/damage particles, `[E]`/`[T]`/`[O]`/`[K]`/`[L]`/`[H]` panels |
| `scripts/helicopter_controller.gd` | Bell-206 flight physics, ground effect, rotor downwash dust, blinking strobe, searchlight cone, procedural rotor audio |
| `scripts/train_controller.gd` | 3-car articulated *Silverpine Express* looping the 30-point spline with 3 station stops & `[E]` boarding |
| `scripts/showroom_controller.gd` | *Auto Gallery Motors*: 6 display vehicles, rotating NSX turntable, roof cutaway, `[E]` catalog delivery |
| `scripts/camp_controller.gd` | *Silverpine Camp*: flickering flames/light, embers/smoke, bobbing lilies, water polish, perimeter pines & campfire seating |
| `scripts/npc_walker.gd` | Sidewalk & crosswalk NPC loopers with raycast grounding & frustum animation culling |
| `scripts/world_chunk_manager.gd` | True background threaded streaming (`ResourceLoader.load_threaded_request`), dynamic RAM unload, 6-plane frustum culling |
| `scripts/draw_call_batcher.gd` | Automatic per-chunk `SurfaceTool` batching (`-53.2%` draw calls) preserving Jolt colliders |
| `scripts/occlusion_culler.gd` | 8 native `BoxOccluder3D` volumes + fast analytical GL-Compat ray-vs-AABB occlusion |
| `scripts/hill_detail_controller.gd` | Procedural terrain detail shader + `360` Jolt-grounded hillside pines, shrubs & boulders |
| `scripts/procedural_materials.gd` | 8 cached seamless procedural PBR normal maps (asphalt, concrete, brick, plaster, wood, roof, car flake, tire rubber) |
| `scripts/trim_sheet_library.gd` | Shared `512×512` 8-band architectural trim sheet atlas (1 shared material/draw call) |
| `scripts/procedural_district_gen.gd` | Seeded generator for empty lots (`LOT_W1..W4`, `LOT_S3`) using the shared trim sheet |
| `scripts/wind_sway.gd` | Zero-CPU GPU vertex shader wind sway for trees & bushes |
| `scripts/volumetric_lighting.gd` | Fresnel-faded additive headlight/searchlight/streetlamp beams & god-rays (physics-scaled by Day/Golden/Overcast/Night) |
| `scripts/baked_ao_lighting.gd` | Pre-baked building ground AO pads & shadow-free interior GI bounce lights |
| `scripts/world_particles.gd` | Ambient Cafe steam, House chimney smoke, Camp fireflies & dust motes |
| `scripts/pistol_system.gd` | `[G]` equip, `RMB` aim, `LMB` fire, `[R]` reload, muzzle flash, tracers, sparks & procedural gunshot audio |
| `scripts/settings_menu.gd` | `[Esc]` pause/settings menu (quality, sky/time, shadows, V-Sync, fullscreen, FOV, sensitivity), saved to `user://settings.cfg` |
| `scripts/chunk_debug_overlay.gd` | `[F3]` 3D chunk grid, empty-lot labels & live stats (`Loaded/FC/OC/Batched Draws`); `[F4]` copies coords |
| `scripts/hud.gd` | Minimal top-left FPS/mode chip, `[F1]` toggleable controls hint, prompt pill, crosshair, showroom modal |
| `scripts/chunk_baker.gd` | One-shot headless baker converting `world_city.glb` → `scenes/chunks/*.scn` |

---

## 3. Controls Cheat Sheet

- **Movement**: `WASD` move • `Shift` sprint • `Space` jump • `V` cycle camera (`TPP` → `TPP Close` → `FPP`) • Free 360° mouse look
- **Pistol**: `G` equip/holster • `Right Click` aim over shoulder (ADS) • `Left Click` fire • `R` reload
- **Interact**: `E` doors / chairs / beds / campfire benches / elevator / train boarding / showroom desk / nearest car panel
- **Cars**: `F` drive/exit • `Space` handbrake drift • `O` doors • `K` hood • `L` trunk • `T` roof/hatch (Mini/NSX) or lights • `H` headlights • `X` repair
- **Helicopter**: `F` pilot/exit • `Space` climb • `C`/`Shift` descend • `WASD` pitch/bank • `Q`/`E` yaw • `H` searchlight
- **UI & Dev**: `Esc` Pause/Settings • `F1` toggle controls bar • `F3` 3D chunk grid & coords • `F4` copy `(X, Y, Z)` + chunk • `F11` fullscreen

---

## 4. Re-baking Chunks (Only After Re-exporting `world_city.glb`)

If you ever re-export the Three.js world via `http://localhost:3000/?exportGodot=1`, refresh the `.scn` streaming chunks once:

```powershell
& "C:\PATH\TO\Godot_v4.8-stable_win64_console.exe" --headless --path ".\godot" --script "res://scripts/chunk_baker.gd"
```

---

## 5. Exporting a Shareable `.exe` for Friends

1. Open `godot/project.godot` in Godot 4.8.
2. Go to **Editor → Manage Export Templates → Download and Install** (one-time per PC).
3. Go to **Project → Export → Add… → Windows Desktop**.
4. Click **Export Project** → save `TheDeductibleDetective.exe` (enable **Embed PCK** to ship a single `.exe` file).

---

## 6. Editing Blender Assets on Another PC

See [BLENDER_SETUP_NOTE.md](./BLENDER_SETUP_NOTE.md) for connecting Blender 5.x + the Blender Lab MCP add-on.
