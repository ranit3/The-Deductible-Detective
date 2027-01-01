# Continuing Development with Blender on Another PC

## 1. Sync the project
```bash
git clone https://github.com/ranit3/The-Deductible-Detective.git
# (or if already cloned)
git pull origin main

npm install
npm run dev
```

## 2. Install & connect Blender
1. Install **Blender** from https://www.blender.org/download/ (5.x recommended).
2. Download and install the official **Blender Lab MCP** add-on from https://www.blender.org/lab/mcp-server/ (*Edit → Preferences → Add-ons → Install from Disk...*).
3. Enable the add-on in Blender and **Start** its server from the add-on preferences/panel.
4. In **Antigravity**, ensure the **Blender** plugin is installed/enabled in the Plugins Manager (connection is configured automatically).
5. Keep Blender open whenever rigging, editing, animating, or exporting `.glb` assets.

## 3. Notes when switching PCs
- Exported game-ready assets in `public/models/` (including `civic_ek9.glb`, `porsche_930.glb`, `executive_sedan.glb`, `mini_cooper.glb`, `honda_nsx.glb`, `kawasaki_h2r.glb`, and `detective.glb`) **are tracked in Git** and sync automatically on `git pull`.
- Raw unedited source files dropped into the root `models/` folder (for example `models/executive_sedan.glb`) are **not** tracked in Git—copy those manually only if you need the untouched originals.
- Latest synced milestone on `main`: **`236a65d`** (rigged Mercedes W210 sedan, rotated OBB car collision, FPS optimizations, and Blender `EnterCar` / `DriveIdle` animations on `detective.glb`).
