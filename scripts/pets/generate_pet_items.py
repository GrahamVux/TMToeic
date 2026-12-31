import argparse
import math
import sys
import tempfile
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Vector

DEFAULT_OUT_DIR = Path(tempfile.gettempdir()) / "tmtoeic-pet-items-png"


def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    parser.add_argument("--res", type=int, default=512)
    return parser.parse_args(argv)


def reset_scene(res: int):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    render_prop = bpy.types.RenderSettings.bl_rna.properties["engine"]
    available = [i.identifier for i in render_prop.enum_items]
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in available else "CYCLES"
    scene.render.resolution_x = res
    scene.render.resolution_y = res
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    if scene.render.engine == "CYCLES":
        scene.cycles.device = "CPU"
        scene.cycles.samples = 24
    elif hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 32

    world = bpy.data.worlds.new("Studio")
    scene.world = world
    if world.node_tree:
        bg = world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs[0].default_value = (0.95, 0.97, 1.0, 1.0)
            bg.inputs[1].default_value = 0.7

    def add_light(name, loc, energy, color, size):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.color = color
        ld.size = size
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (Vector((0, 0, 0)) - lo.location).to_track_quat("-Z", "Y").to_euler()

    add_light("Key", Vector((3.2, -3.5, 4.0)), 180.0, (1.0, 0.97, 0.92), 2.8)
    add_light("Fill", Vector((-3.6, -2.5, 1.8)), 75.0, (0.85, 0.93, 1.0), 3.6)
    add_light("Rim", Vector((-1.0, 3.8, 3.2)), 140.0, (1.0, 0.98, 0.95), 2.6)
    return scene


def make_mat(name, color, metallic=0.0, roughness=0.32, emission=None, emission_strength=0.0, coat=0.35, transmission=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = transmission
    if emission and emission_strength > 0 and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def assign_smooth(obj, mat):
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True


def frame_and_render(scene, out_path: Path, elev_deg=18.0, az_deg=22.0):
    meshes = [o for o in scene.objects if o.type == "MESH"]
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for o in meshes:
        for c in o.bound_box:
            wc = o.matrix_world @ Vector(c)
            mins = Vector((min(mins.x, wc.x), min(mins.y, wc.y), min(mins.z, wc.z)))
            maxs = Vector((max(maxs.x, wc.x), max(maxs.y, wc.y), max(maxs.z, wc.z)))
    center = (mins + maxs) * 0.5
    size = maxs - mins
    radius = max(size.length * 0.5, 0.2)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = 50.0
    cam_obj = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    fov = 2.0 * math.atan((cam_data.sensor_width * 0.5) / cam_data.lens)
    dist = max((radius / math.sin(fov * 0.5)) * 1.18, max(size.x, size.y, size.z) * 1.9)
    el = math.radians(elev_deg)
    az = math.radians(az_deg)
    cam_obj.location = center + Vector((
        math.sin(az) * math.cos(el) * dist,
        -math.cos(az) * math.cos(el) * dist,
        math.sin(el) * dist,
    ))
    cam_obj.rotation_euler = (center - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = str(out_path)
    bpy.ops.render.render(write_still=True)


def add_egg_mesh(name="Egg", rx=0.68, rz=0.92, flatten=False):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=32, radius=1.0)
    for v in bm.verts:
        z = v.co.z
        # Classic egg taper: slightly narrower at top (+Z), fuller at bottom (-Z)
        taper = 1.0 - 0.22 * z - 0.04 * (z * z)
        v.co.x *= rx * taper
        v.co.y *= rx * taper
        v.co.z *= rz
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if flatten:
        for p in obj.data.polygons:
            p.use_smooth = False
    return obj


def build_egg(out_path: Path, body_color, accent_color, ring_color=None, spots=False, faceted=False, crown=False, emissive_accent=0.0):
    scene = reset_scene(out_path_res)
    egg = add_egg_mesh(flatten=faceted)
    mat_body = make_mat("EggBody", body_color, metallic=0.12 if faceted else 0.05, roughness=0.22 if not faceted else 0.18, coat=0.75)
    egg.data.materials.append(mat_body)
    if not faceted:
        for p in egg.data.polygons:
            p.use_smooth = True

    if ring_color:
        mat_ring = make_mat("Ring", ring_color, metallic=0.85, roughness=0.18, emission=ring_color, emission_strength=emissive_accent, coat=0.6)
        bpy.ops.mesh.primitive_torus_add(major_radius=0.69, minor_radius=0.055, location=(0, 0, -0.04))
        ring = bpy.context.active_object
        ring.rotation_euler = Euler((math.radians(8), math.radians(-10), 0))
        assign_smooth(ring, mat_ring)

        bpy.ops.mesh.primitive_torus_add(major_radius=0.62, minor_radius=0.032, location=(0, 0, 0.28))
        r2 = bpy.context.active_object
        r2.rotation_euler = Euler((math.radians(-12), math.radians(8), 0))
        assign_smooth(r2, mat_ring)

    if spots:
        mat_spot = make_mat("Spot", accent_color, roughness=0.35, coat=0.45)
        spot_coords = [
            (0.32, -0.58, 0.22, 0.13),
            (-0.26, -0.60, -0.18, 0.16),
            (0.18, -0.62, -0.38, 0.11),
            (-0.42, -0.45, 0.30, 0.12),
            (0.50, -0.30, -0.12, 0.14),
            (-0.08, -0.67, 0.04, 0.10),
        ]
        for i, (x, y, z, sr) in enumerate(spot_coords):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=sr, location=(x, y, z))
            sp = bpy.context.active_object
            sp.scale = (1.0, 0.55, 1.0)
            sp.rotation_euler = Vector((x, y, z)).to_track_quat("Y", "Z").to_euler()
            assign_smooth(sp, mat_spot)

    if crown:
        mat_gold = make_mat("CrownGold", (1.0, 0.78, 0.18), metallic=0.95, roughness=0.14, emission=(1.0, 0.72, 0.18), emission_strength=0.65)
        bpy.ops.mesh.primitive_torus_add(major_radius=0.88, minor_radius=0.045, location=(0, 0, 0.10))
        halo = bpy.context.active_object
        halo.rotation_euler = Euler((math.radians(65), math.radians(15), 0))
        assign_smooth(halo, mat_gold)
        # Floating star crest at top
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.18, depth=0.36, location=(0, 0, 1.15))
        gem = bpy.context.active_object
        assign_smooth(gem, make_mat("TopGem", (0.98, 0.92, 0.55), metallic=0.4, roughness=0.08, emission=(1.0, 0.85, 0.3), emission_strength=1.5))
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.18, depth=0.28, location=(0, 0, 0.90), rotation=(math.pi, 0, 0))
        gem2 = bpy.context.active_object
        assign_smooth(gem2, make_mat("BotGem", (0.98, 0.92, 0.55), metallic=0.4, roughness=0.08, emission=(1.0, 0.85, 0.3), emission_strength=1.2))

    frame_and_render(scene, out_path, elev_deg=14.0, az_deg=18.0)


def build_food_common(out_path: Path):
    """Golden-green ceramic bowl filled with nutritious kibble pellets."""
    scene = reset_scene(out_path_res)
    mat_bowl = make_mat("Bowl", (0.20, 0.65, 0.42), roughness=0.24, coat=0.7)
    mat_rim = make_mat("BowlRim", (0.95, 0.86, 0.62), roughness=0.28, coat=0.6)
    mat_kibble = make_mat("Kibble", (0.58, 0.35, 0.16), roughness=0.55, coat=0.15)
    mat_kibble2 = make_mat("KibbleLite", (0.76, 0.50, 0.22), roughness=0.50, coat=0.15)

    # Outer bowl (squashed tapered cylinder)
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=0.78, radius2=0.58, depth=0.55, location=(0, 0, -0.05), rotation=(math.pi, 0, 0))
    bowl = bpy.context.active_object
    assign_smooth(bowl, mat_bowl)

    bpy.ops.mesh.primitive_torus_add(major_radius=0.77, minor_radius=0.065, location=(0, 0, 0.22))
    rim = bpy.context.active_object
    assign_smooth(rim, mat_rim)

    # Mound of kibble pellets
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.58, location=(0, 0, 0.12))
    base = bpy.context.active_object
    base.scale = (1.15, 1.15, 0.42)
    assign_smooth(base, mat_kibble)

    pellet_offsets = [
        (0.0, 0.0, 0.40), (0.22, 0.10, 0.35), (-0.20, 0.14, 0.34),
        (0.10, -0.22, 0.34), (-0.18, -0.18, 0.32), (0.38, -0.05, 0.28),
        (-0.36, -0.02, 0.28), (0.04, 0.36, 0.29), (-0.06, -0.36, 0.27),
        (0.28, 0.28, 0.27), (-0.28, 0.26, 0.26), (0.28, -0.26, 0.26),
        (-0.28, -0.28, 0.25), (0.44, 0.16, 0.22), (-0.42, 0.18, 0.22),
    ]
    for i, (x, y, z) in enumerate(pellet_offsets):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.145, location=(x, y, z))
        p = bpy.context.active_object
        p.scale = (1.1, 0.95, 0.72)
        p.rotation_euler = Euler((i * 0.5, i * 0.8, i * 0.4))
        assign_smooth(p, mat_kibble2 if i % 2 == 0 else mat_kibble)

    frame_and_render(scene, out_path, elev_deg=26.0, az_deg=20.0)


def build_food_rare(out_path: Path):
    """Glossy salmon-orange fish biscuit treat with teal plate."""
    scene = reset_scene(out_path_res)
    mat_fish = make_mat("Salmon", (0.98, 0.42, 0.20), roughness=0.25, coat=0.75)
    mat_belly = make_mat("Cream", (1.0, 0.86, 0.72), roughness=0.32, coat=0.5)
    mat_fin = make_mat("Fin", (0.14, 0.68, 0.78), roughness=0.28, coat=0.6)
    mat_eye = make_mat("Eye", (0.08, 0.10, 0.16), roughness=0.1, coat=0.9)

    # Fish body
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.62, location=(-0.10, 0, 0))
    body = bpy.context.active_object
    body.scale = (1.28, 0.55, 0.82)
    assign_smooth(body, mat_fish)

    # Cream stripes / belly
    for sx in (-0.28, 0.0, 0.26):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.38 if sx != 0 else 0.44, minor_radius=0.055, location=(sx - 0.08, 0, 0))
        st = bpy.context.active_object
        st.rotation_euler = Euler((0, math.pi * 0.5, 0))
        st.scale = (1.0, 0.78, 1.0)
        assign_smooth(st, mat_belly)

    # Tail fin
    bpy.ops.mesh.primitive_cone_add(vertices=3, radius1=0.45, depth=0.62, location=(0.82, 0, 0), rotation=(0, -math.pi * 0.5, 0))
    tail = bpy.context.active_object
    tail.scale = (1.0, 0.35, 1.0)
    assign_smooth(tail, mat_fin)

    # Dorsal fin
    bpy.ops.mesh.primitive_cone_add(vertices=3, radius1=0.28, depth=0.40, location=(-0.05, 0, 0.55), rotation=(math.pi * 0.12, math.radians(-18), 0))
    dfin = bpy.context.active_object
    dfin.scale = (1.1, 0.3, 1.0)
    assign_smooth(dfin, mat_fin)

    # Cute eye
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.085, location=(-0.55, -0.28, 0.12))
    eye = bpy.context.active_object
    assign_smooth(eye, mat_eye)

    # Subtle tilt for charm
    for o in scene.objects:
        if o.type == "MESH":
            o.rotation_euler.z += math.radians(-15)

    frame_and_render(scene, out_path, elev_deg=18.0, az_deg=16.0)


def build_food_epic(out_path: Path):
    """Vibrant magenta-ruby crystalline star fruit with golden leaf."""
    scene = reset_scene(out_path_res)
    mat_fruit = make_mat("Berry", (0.86, 0.16, 0.48), metallic=0.12, roughness=0.16, emission=(0.95, 0.22, 0.55), emission_strength=0.35, coat=0.9)
    mat_gold = make_mat("LeafGold", (0.98, 0.78, 0.20), metallic=0.85, roughness=0.20, coat=0.6)
    mat_stem = make_mat("Stem", (0.36, 0.22, 0.12), roughness=0.55)

    # Main star-berry lobes (5 rounded ribs)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.62, location=(0, 0, 0))
    core = bpy.context.active_object
    assign_smooth(core, mat_fruit)

    for i in range(5):
        ang = i * (2 * math.pi / 5)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.40, location=(math.cos(ang) * 0.32, math.sin(ang) * 0.32, 0))
        lobe = bpy.context.active_object
        lobe.scale = (1.0, 1.0, 1.25)
        assign_smooth(lobe, mat_fruit)

    # Stem + twin golden leaves
    bpy.ops.mesh.primitive_cylinder_add(radius=0.065, depth=0.36, location=(0, 0, 0.72))
    assign_smooth(bpy.context.active_object, mat_stem)

    for side in (-1, 1):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.26, location=(side * 0.28, -0.06, 0.78))
        leaf = bpy.context.active_object
        leaf.scale = (1.25, 0.42, 0.32)
        leaf.rotation_euler = Euler((0, math.radians(-22 * side), math.radians(15 * side)))
        assign_smooth(leaf, mat_gold)

    # Sparkle ring
    bpy.ops.mesh.primitive_torus_add(major_radius=0.92, minor_radius=0.03, location=(0, 0, 0.05))
    spark = bpy.context.active_object
    spark.rotation_euler = Euler((math.radians(68), math.radians(-20), 0))
    assign_smooth(spark, make_mat("Spark", (1.0, 0.85, 0.4), metallic=0.8, roughness=0.1, emission=(1.0, 0.8, 0.3), emission_strength=1.4))

    frame_and_render(scene, out_path, elev_deg=16.0, az_deg=20.0)


def build_food_legendary(out_path: Path):
    """Ornate golden glass nectar vial with glowing amber honey & cork."""
    scene = reset_scene(out_path_res)
    mat_honey = make_mat("Honey", (1.0, 0.66, 0.08), metallic=0.15, roughness=0.08, emission=(1.0, 0.62, 0.08), emission_strength=0.95, coat=1.0)
    mat_glass = make_mat("GoldTrim", (0.98, 0.82, 0.32), metallic=0.92, roughness=0.14, coat=0.8)
    mat_cork = make_mat("Cork", (0.62, 0.40, 0.22), roughness=0.72)

    # Potion bulb
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.66, location=(0, 0, -0.15))
    bulb = bpy.context.active_object
    bulb.scale = (1.0, 1.0, 1.06)
    assign_smooth(bulb, mat_honey)

    # Gold waist band & neck collar
    bpy.ops.mesh.primitive_torus_add(major_radius=0.68, minor_radius=0.055, location=(0, 0, -0.15))
    assign_smooth(bpy.context.active_object, mat_glass)

    bpy.ops.mesh.primitive_cylinder_add(radius=0.25, depth=0.45, location=(0, 0, 0.58))
    assign_smooth(bpy.context.active_object, mat_honey)

    bpy.ops.mesh.primitive_torus_add(major_radius=0.28, minor_radius=0.055, location=(0, 0, 0.72))
    assign_smooth(bpy.context.active_object, mat_glass)

    # Cork stopper
    bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=0.22, radius2=0.18, depth=0.30, location=(0, 0, 0.90), rotation=(math.pi, 0, 0))
    assign_smooth(bpy.context.active_object, mat_cork)

    # Floating glowing halo
    bpy.ops.mesh.primitive_torus_add(major_radius=0.95, minor_radius=0.032, location=(0, 0, 0.05))
    halo = bpy.context.active_object
    halo.rotation_euler = Euler((math.radians(72), math.radians(18), 0))
    assign_smooth(halo, make_mat("Halo", (1.0, 0.90, 0.45), metallic=0.8, roughness=0.1, emission=(1.0, 0.85, 0.35), emission_strength=1.5))

    frame_and_render(scene, out_path, elev_deg=14.0, az_deg=18.0)


def build_evo_stone(out_path: Path):
    """Faceted emerald-cyan hexagonal evolution crystal with golden base ring."""
    scene = reset_scene(out_path_res)
    mat_crystal = make_mat(
        "Crystal",
        (0.10, 0.86, 0.72),
        metallic=0.25,
        roughness=0.10,
        emission=(0.12, 0.92, 0.78),
        emission_strength=0.75,
        coat=1.0,
    )
    mat_side = make_mat(
        "CrystalSub",
        (0.22, 0.62, 0.96),
        metallic=0.25,
        roughness=0.12,
        emission=(0.22, 0.68, 1.0),
        emission_strength=0.60,
        coat=1.0,
    )
    mat_gold = make_mat("Gold", (1.0, 0.80, 0.24), metallic=0.95, roughness=0.16)

    # Main tall crystal
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.45, radius2=0.0, depth=1.05, location=(0, 0, 0.62))
    top = bpy.context.active_object
    top.data.materials.append(mat_crystal)

    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.45, depth=0.78, location=(0, 0, -0.28))
    mid = bpy.context.active_object
    mid.data.materials.append(mat_crystal)

    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.45, radius2=0.0, depth=0.48, location=(0, 0, -0.90), rotation=(math.pi, 0, 0))
    bot = bpy.context.active_object
    bot.data.materials.append(mat_crystal)

    # Side crystal shards
    for side, ang in ((-1, 28), (1, -24)):
        bpy.ops.mesh.primitive_cone_add(
            vertices=5,
            radius1=0.24,
            radius2=0.0,
            depth=0.95,
            location=(side * 0.48, -0.08, -0.18),
            rotation=(math.radians(8), math.radians(ang), 0),
        )
        shard = bpy.context.active_object
        shard.data.materials.append(mat_side)

    # Orbiting gold ring
    bpy.ops.mesh.primitive_torus_add(major_radius=0.82, minor_radius=0.036, location=(0, 0, -0.05))
    ring = bpy.context.active_object
    ring.rotation_euler = Euler((math.radians(68), math.radians(-22), 0))
    assign_smooth(ring, mat_gold)

    frame_and_render(scene, out_path, elev_deg=14.0, az_deg=20.0)


out_path_res = 512


def main():
    global out_path_res
    args = parse_args()
    out_dir = args.out_dir.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path_res = args.res

    jobs = [
        ("food-common", lambda p: build_food_common(p)),
        ("food-rare", lambda p: build_food_rare(p)),
        ("food-epic", lambda p: build_food_epic(p)),
        ("food-legendary", lambda p: build_food_legendary(p)),
        ("egg-common", lambda p: build_egg(p, (0.94, 0.92, 0.82), (0.34, 0.66, 0.40), spots=True)),
        ("egg-rare", lambda p: build_egg(p, (0.16, 0.56, 0.92), (0.72, 0.92, 1.0), ring_color=(0.76, 0.92, 1.0), emissive_accent=0.35)),
        ("egg-epic", lambda p: build_egg(p, (0.78, 0.14, 0.34), (1.0, 0.78, 0.24), ring_color=(1.0, 0.78, 0.24), faceted=True, emissive_accent=0.55)),
        ("egg-legendary", lambda p: build_egg(p, (1.0, 0.82, 0.22), (1.0, 0.96, 0.72), ring_color=(1.0, 0.94, 0.58), crown=True, emissive_accent=0.9)),
        ("evo-stone", lambda p: build_evo_stone(p)),
    ]

    for item_id, fn in jobs:
        target = out_dir / f"{item_id}.png"
        fn(target)
        print(f"[OK] Rendered {target}")


if __name__ == "__main__":
    main()
