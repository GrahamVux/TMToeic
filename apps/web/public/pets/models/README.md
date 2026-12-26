# 3D Pet Models

`PetModelViewer` resolves 3D models from `apps/web/public/pets/models/` using `manifest.json`:

1. **Painted / textured (`models/` → `"models"` in `manifest.json`)** — rendered via `<model-viewer>`.
2. **Fallback SVG (`ProceduralPetFigure`)** — shown for any form not listed in `manifest.json` (zero 404 console errors).

When adding or updating a painted `.glb`, place it in `apps/web/public/pets/models/` and include its filename in `"models"` in `manifest.json`.

There are **22 species × 3 stages = 66 `.glb` models** (`<species-id>-stage-<1|2|3>.glb`), matching `PET_SPECIES` in `packages/shared/src/pets.ts`.
