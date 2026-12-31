import argparse
import json
import math
import os
import struct
import sys
import tempfile
from pathlib import Path

import bpy
from mathutils import Vector

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_MODELS_DIR = REPO_ROOT / "apps" / "web" / "public" / "pets" / "models"
DEFAULT_PNG_DIR = Path(tempfile.gettempdir()) / "tmtoeic-pet-build-pngs"
MAX_CLOUDFLARE_BYTES = 25 * 1024 * 1024


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Render pet thumbnails and compress GLB models with Draco + WebP.")
    parser.add_argument("--models-dir", type=Path, default=DEFAULT_MODELS_DIR)
    parser.add_argument("--png-dir", type=Path, default=DEFAULT_PNG_DIR)
    parser.add_argument("--res", type=int, default=512)
    parser.add_argument("--max-tex", type=int, default=1024)
    parser.add_argument("--skip-compress", action="store_true")
    return parser.parse_args(argv)


def is_glb_draco_compressed(glb_path: Path) -> bool:
    try:
        with glb_path.open("rb") as f:
            header = f.read(20)
            if len(header) < 20:
                return False
            magic, _version, _length = struct.unpack_from("<4sII", header, 0)
            if magic != b"glTF":
                return False
            chunk_len, chunk_type = struct.unpack_from("<II", header, 12)
            if chunk_type != 0x4E4F534A:  # JSON
                return False
            json_bytes = f.read(chunk_len)
        doc = json.loads(json_bytes.decode("utf-8"))
        used = doc.get("extensionsUsed") or []
        required = doc.get("extensionsRequired") or []
        return "KHR_draco_mesh_compression" in used or "KHR_draco_mesh_compression" in required
    except Exception:
        return False


def choose_engine():
    render_prop = bpy.types.RenderSettings.bl_rna.properties["engine"]
    available = [item.identifier for item in render_prop.enum_items]
    for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT", "CYCLES"):
        if eng in available:
            return eng
    return available[0]


def configure_scene(scene, engine_name: str, res: int):
    scene.render.engine = engine_name
    scene.render.resolution_x = res
    scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"

    scene.view_settings.view_transform = "Standard"
    try:
        scene.view_settings.look = "None"
    except Exception:
        pass
    scene.view_settings.exposure = 0.0

    if engine_name == "CYCLES":
        scene.cycles.device = "CPU"
        scene.cycles.samples = 16
        scene.cycles.use_denoising = False
        scene.cycles.transparent_max_bounces = 8
    elif "EEVEE" in engine_name and hasattr(scene, "eevee"):
        if hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = 32
        if hasattr(scene.eevee, "use_shadows"):
            scene.eevee.use_shadows = True

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    if world.node_tree:
        bg = world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs[0].default_value = (0.95, 0.97, 1.0, 1.0)
            bg.inputs[1].default_value = 0.55


def compute_mesh_bounds(objs):
    mins = Vector((float("inf"), float("inf"), float("inf")))
    maxs = Vector((float("-inf"), float("-inf"), float("-inf")))
    found = False
    for obj in objs:
        if obj.type != "MESH" or not obj.data.vertices:
            continue
        found = True
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            mins.x = min(mins.x, wc.x)
            mins.y = min(mins.y, wc.y)
            mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x)
            maxs.y = max(maxs.y, wc.y)
            maxs.z = max(maxs.z, wc.z)
    if not found:
        return Vector((0, 0, 0)), Vector((1, 1, 1))
    return (mins + maxs) * 0.5, maxs - mins


def add_camera_and_lights(scene, center: Vector, size: Vector):
    max_dim = max(size.x, size.y, size.z, 0.001)
    radius = math.sqrt(size.x * size.x + size.y * size.y + size.z * size.z) * 0.5

    cam_data = bpy.data.cameras.new("Camera")
    cam_data.lens = 50.0
    cam_obj = bpy.data.objects.new("Camera", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    fov = 2.0 * math.atan((cam_data.sensor_width * 0.5) / cam_data.lens)
    dist = max((radius / math.sin(fov * 0.5)) * 1.12, max_dim * 1.85)

    # glTF +Z forward maps to Blender -Y forward after import_scene.gltf.
    az = math.radians(20.0)
    el = math.radians(15.0)
    offset = Vector((
        math.sin(az) * math.cos(el) * dist,
        -math.cos(az) * math.cos(el) * dist,
        math.sin(el) * dist,
    ))
    cam_obj.location = center + offset
    cam_obj.rotation_euler = (center - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    cam_data.clip_start = max(0.001, dist * 0.01)
    cam_data.clip_end = max(100.0, dist * 20.0)

    def add_area_light(name, loc_offset, energy, color, light_size):
        ld = bpy.data.lights.new(name=name, type="AREA")
        ld.energy = energy * (dist * dist)
        ld.color = color
        ld.size = light_size * max_dim
        lo = bpy.data.objects.new(name=name, object_data=ld)
        scene.collection.objects.link(lo)
        lo.location = center + loc_offset * dist
        lo.rotation_euler = (center - lo.location).to_track_quat("-Z", "Y").to_euler()

    add_area_light("KeyLight", Vector((0.85, -1.0, 0.95)), 2.2, (1.0, 0.97, 0.93), 1.6)
    add_area_light("FillLight", Vector((-1.05, -0.75, 0.45)), 0.95, (0.85, 0.92, 1.0), 2.2)
    add_area_light("RimLight", Vector((-0.3, 1.1, 0.9)), 1.5, (0.95, 0.98, 1.0), 1.8)


def render_current_scene(scene, out_png: Path, engine_name: str, res: int):
    meshes = [o for o in scene.objects if o.type == "MESH"]
    center, size = compute_mesh_bounds(meshes)
    configure_scene(scene, engine_name, res=res)
    add_camera_and_lights(scene, center, size)
    scene.render.filepath = str(out_png)
    bpy.ops.render.render(write_still=True)


def compress_and_verify(orig_glb: Path, max_tex: int, orig_mat_count: int):
    tmp_path = orig_glb.with_suffix(".opt.tmp.glb")
    if tmp_path.exists():
        tmp_path.unlink()

    resized = []
    for img in bpy.data.images:
        if img.type != "IMAGE":
            continue
        if img.name in ("Render Result", "Viewer Node"):
            continue
        w, h = img.size[0], img.size[1]
        if w <= 0 or h <= 0:
            continue
        if max(w, h) > max_tex:
            scale = max_tex / float(max(w, h))
            nw = max(1, int(round(w * scale)))
            nh = max(1, int(round(h * scale)))
            img.scale(nw, nh)
            try:
                img.pack()
            except Exception:
                pass
            resized.append({"name": img.name, "from": [w, h], "to": [nw, nh]})

    op_props = bpy.ops.export_scene.gltf.get_rna_type().properties
    fmt_prop = op_props.get("export_image_format")
    supported_fmts = [i.identifier for i in fmt_prop.enum_items] if fmt_prop else []
    img_fmt = "WEBP" if "WEBP" in supported_fmts else ("JPEG" if "JPEG" in supported_fmts else "AUTO")

    kwargs = {
        "filepath": str(tmp_path),
        "export_format": "GLB",
        "export_draco_mesh_compression_enable": True,
        "export_draco_mesh_compression_level": 6,
        "export_image_format": img_fmt,
    }
    if "export_image_quality" in op_props:
        kwargs["export_image_quality"] = 80
    if "export_draco_position_quantization" in op_props:
        kwargs["export_draco_position_quantization"] = 14
    if "export_draco_normal_quantization" in op_props:
        kwargs["export_draco_normal_quantization"] = 10
    if "export_draco_texcoord_quantization" in op_props:
        kwargs["export_draco_texcoord_quantization"] = 12

    bpy.ops.export_scene.gltf(**kwargs)

    orig_size = orig_glb.stat().st_size
    opt_size = tmp_path.stat().st_size
    if opt_size <= 0 or opt_size >= orig_size:
        tmp_path.unlink(missing_ok=True)
        raise RuntimeError(f"Compressed file not smaller ({opt_size} >= {orig_size})")
    if opt_size >= MAX_CLOUDFLARE_BYTES:
        tmp_path.unlink(missing_ok=True)
        raise RuntimeError(f"Compressed file exceeds 25 MiB limit ({opt_size} bytes)")

    # Mandatory re-import sanity check
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(tmp_path))
    re_meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    re_polys = sum(len(m.data.polygons) for m in re_meshes)
    re_mats = len(bpy.data.materials)
    if not re_meshes or re_polys <= 0:
        tmp_path.unlink(missing_ok=True)
        raise RuntimeError("Re-import check failed: empty meshes/polygons")
    if orig_mat_count > 0 and re_mats <= 0:
        tmp_path.unlink(missing_ok=True)
        raise RuntimeError("Re-import check failed: missing materials")

    os.replace(tmp_path, orig_glb)
    return {
        "status": "compressed",
        "orig_bytes": orig_size,
        "opt_bytes": opt_size,
        "format": img_fmt,
        "resized_textures": resized,
        "reimport_meshes": len(re_meshes),
        "reimport_polys": re_polys,
        "reimport_materials": re_mats,
    }


def main():
    args = parse_args()
    models_dir = args.models_dir.resolve()
    png_dir = args.png_dir.resolve()
    png_dir.mkdir(parents=True, exist_ok=True)

    glbs = sorted(models_dir.glob("*.glb"))
    if not glbs:
        print(f"[ERROR] No .glb files found in {models_dir}", file=sys.stderr)
        sys.exit(1)

    engine_name = choose_engine()
    print(f"[INFO] Blender {bpy.app.version_string} | engine={engine_name} | files={len(glbs)}")

    total_orig = 0
    total_after = 0
    skipped = 0
    errors = []
    results = []

    for idx, glb_path in enumerate(glbs, 1):
        stem = glb_path.stem
        out_png = png_dir / f"{stem}.png"
        orig_bytes = glb_path.stat().st_size
        total_orig += orig_bytes
        already_draco = is_glb_draco_compressed(glb_path)

        try:
            bpy.ops.wm.read_factory_settings(use_empty=True)
            bpy.ops.import_scene.gltf(filepath=str(glb_path))
            orig_mat_count = len(bpy.data.materials)

            try:
                render_current_scene(bpy.context.scene, out_png, engine_name, res=args.res)
            except Exception as render_exc:
                if engine_name != "CYCLES":
                    print(f"[WARN] {engine_name} failed ({render_exc}), switching to CYCLES")
                    engine_name = "CYCLES"
                    bpy.ops.wm.read_factory_settings(use_empty=True)
                    bpy.ops.import_scene.gltf(filepath=str(glb_path))
                    orig_mat_count = len(bpy.data.materials)
                    render_current_scene(bpy.context.scene, out_png, engine_name, res=args.res)
                else:
                    raise

            if args.skip_compress or already_draco:
                reason = "skip-compress flag" if args.skip_compress else "already Draco"
                skipped += 1
                total_after += orig_bytes
                entry = {
                    "file": glb_path.name,
                    "status": f"skipped ({reason})",
                    "orig_bytes": orig_bytes,
                    "opt_bytes": orig_bytes,
                }
            else:
                # Re-import cleanly before export so studio lights/camera aren't exported.
                bpy.ops.wm.read_factory_settings(use_empty=True)
                bpy.ops.import_scene.gltf(filepath=str(glb_path))
                info = compress_and_verify(glb_path, max_tex=args.max_tex, orig_mat_count=orig_mat_count)
                total_after += info["opt_bytes"]
                entry = {"file": glb_path.name, **info}

            results.append(entry)
            pct = (1.0 - entry["opt_bytes"] / float(orig_bytes)) * 100.0 if orig_bytes else 0.0
            print(
                f"[{idx}/{len(glbs)}] {glb_path.name}: "
                f"{orig_bytes/1024/1024:.2f} -> {entry['opt_bytes']/1024/1024:.2f} MB "
                f"(-{pct:.1f}%) [{entry['status']}]"
            )
        except Exception as exc:
            total_after += orig_bytes
            err_msg = f"{glb_path.name}: {exc}"
            errors.append(err_msg)
            print(f"[ERROR] {err_msg}", file=sys.stderr)

    stats = {
        "blender_version": bpy.app.version_string,
        "engine_used": engine_name,
        "count": len(glbs),
        "skipped": skipped,
        "error_count": len(errors),
        "errors": errors,
        "total_orig_bytes": total_orig,
        "total_after_bytes": total_after,
        "total_reduction_pct": round((1.0 - total_after / float(total_orig)) * 100.0, 1) if total_orig else 0.0,
        "results": results,
    }
    stats_path = png_dir / "build_stats.json"
    stats_path.write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        f"[SUMMARY] {len(glbs)} files | {total_orig/1024/1024:.2f} MB -> {total_after/1024/1024:.2f} MB "
        f"(-{stats['total_reduction_pct']}%) | skipped={skipped} | errors={len(errors)}"
    )
    print(f"[OK] Stats written to {stats_path}")
    if errors:
        sys.exit(1)


if __name__ == "__main__":
    main()
