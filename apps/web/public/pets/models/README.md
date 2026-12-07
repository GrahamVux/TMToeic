# 3D Pet Models (`trelliss-3d`)

`PetModelViewer` resolves 3D models in 2 tiers using `manifest.json`:
1. **Painted / textured (`models/` → `"models"` in `manifest.json`)** — always takes priority.
2. **Raw / unpainted (`models-raw/` → `"rawModels"` in `manifest.json`)** — automatically shown until a painted version is added to `models/` and `"models"`.
3. **Fallback SVG** — shown for any form not listed in either array (zero 404 console errors).

When you finish painting a raw model, simply drop the painted `.glb` into `apps/web/public/pets/models/` and add its filename to `"models"` in `manifest.json` — it immediately overrides the raw model.

## 36 Expected Filenames (12 species × 3 stages)
- `sprout-slime-stage-1.glb`, `sprout-slime-stage-2.glb`, `sprout-slime-stage-3.glb`
- `pebble-pup-stage-1.glb`, `pebble-pup-stage-2.glb`, `pebble-pup-stage-3.glb`
- `cloud-chick-stage-1.glb`, `cloud-chick-stage-2.glb`, `cloud-chick-stage-3.glb`
- `aqua-otter-stage-1.glb`, `aqua-otter-stage-2.glb`, `aqua-otter-stage-3.glb`
- `ember-fox-stage-1.glb`, `ember-fox-stage-2.glb`, `ember-fox-stage-3.glb`
- `jade-owl-stage-1.glb`, `jade-owl-stage-2.glb`, `jade-owl-stage-3.glb`
- `thunder-lynx-stage-1.glb`, `thunder-lynx-stage-2.glb`, `thunder-lynx-stage-3.glb`
- `frost-stag-stage-1.glb`, `frost-stag-stage-2.glb`, `frost-stag-stage-3.glb`
- `crimson-griffin-stage-1.glb`, `crimson-griffin-stage-2.glb`, `crimson-griffin-stage-3.glb`
- `solar-dragon-stage-1.glb`, `solar-dragon-stage-2.glb`, `solar-dragon-stage-3.glb`
- `celestial-phoenix-stage-1.glb`, `celestial-phoenix-stage-2.glb`, `celestial-phoenix-stage-3.glb`
- `aether-qilin-stage-1.glb`, `aether-qilin-stage-2.glb`, `aether-qilin-stage-3.glb`
