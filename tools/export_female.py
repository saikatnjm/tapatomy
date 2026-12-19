"""Place HuBMAP HRA female reference organs (CC BY 4.0) into Tapatomy's body frame and export simplified meshes.

    blender -b --factory-startup --python tools/export_female.py -- GLB_DIR OUT.json [CAP]

GLB_DIR holds the HRA "3d-vh-f-*.glb" files (https://apps.humanatlas.io/api/v1/reference-organs). They share one
body frame (metres, z up, body right = -x, front = -y), the same axes as Tapatomy's Z-Anatomy model, but a different
body. Two maps bring them over:
  * pelvic organs: the female bony pelvis box is fitted to the male pelvis box (hip bones + sacrum), per axis,
    so uterus, tubes and ovaries sit inside the pelvis the app draws;
  * breasts: uniform scale by body height (skin), feet to feet, then a shift in depth so the female chest-skin
    line just below the breasts meets the male one. The Visible Human Female was scanned lying on her back, which
    flattens the breast; for an upright body, breast tissue in front of the chest wall (CHEST_WALL_Y) is projected
    forward by STANDING (about 7 cm nipple projection, a typical upright value).
Only the right-side organs are exported; the app mirrors them (like Z-Anatomy's paired structures).
CAP scales the triangle budget (1 = base set).
"""
import bpy, bmesh, sys, os, json
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
GLB, OUT = args[0], args[1]
CAP = float(args[2]) if len(args) > 2 else 1.0

# Male reference (Blender frame of public/data/body.json), measured with tools/bbox.mjs
MALE_PELVIS = ((-0.135, -0.056, 0.797), (0.135, 0.095, 1.012))
MALE_HEIGHT = 1.742
MALE_FRONT_AT_1_18 = -0.1312  # skin front near the midline at z = 1.18 m (inframammary level)
CHEST_WALL_Y = -0.09  # male skin front under the breast (x -0.12, z 1.19)
STANDING = 1.6

# structure name -> (layer, [glb file, [mesh names]], triangle budget, map, group)
S = {
    "Uterus": ("organ", "3d-vh-f-uterus.glb", ["VH_F_body_of_uterus", "VH_F_fundus_of_uterus", "VH_F_cornua", "VH_F_lower_uterine_segment",
                                              "VH_F_anterior_wall_of_uterus", "VH_F_posterior_wall_of_uterus", "VH_F_abdominal_ostium_of_uterine_tube"], 2400, "pelvis", False),
    "Cervix of uterus": ("organ", "3d-vh-f-uterus.glb", ["VH_F_cervix", "VH_F_internal_cervical_os", "VH_F_external_cervical_os", "VH_F_cervicovaginal_junction"], 900, "pelvis", False),
    "Uterine tube": ("organ", "3d-vh-f-fallopian-tube-r.glb", None, 1600, "pelvis", True),
    "Ovary": ("organ", "3d-vh-f-ovary-r.glb", None, 400, "pelvis", True),
    "Urinary bladder (female)": ("organ", "3d-vh-f-urinary-bladder.glb", None, 1500, "pelvis", False),
    "Breast": ("skin", "3d-vh-f-mammary-gland-r.glb", ["VH_F_fat_R"], 4500, "chest", True),
    "Areola": ("skin", "3d-vh-f-mammary-gland-r.glb", ["VH_F_areola_R", "VH_F_areolar_tubercles_R"], 500, "chest", True),
    "Nipple": ("skin", "3d-vh-f-mammary-gland-r.glb", ["VH_F_nipple_R"], 300, "chest", True),
    "Lobes of mammary gland": ("organ", "3d-vh-f-mammary-gland-r.glb", ["VH_F_mammary_lobes_R"], 1800, "chest", True),
    "Lactiferous ducts": ("organ", "3d-vh-f-mammary-gland-r.glb", ["VH_F_main_lactiferous_ducts_R", "VH_F_main_lactiferous_sinuses_R"], 1400, "chest", True),
    "Suspensory ligaments of breast": ("organ", "3d-vh-f-mammary-gland-r.glb", ["VH_F_suspensory_ligaments_R"], 1400, "chest", True),
}


def load(f):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(GLB, f))
    return {o.name: o for o in bpy.context.scene.objects if o.type == "MESH"}


def world_verts(o):
    return [o.matrix_world @ v.co for v in o.data.vertices]


def box(objs):
    lo = Vector((1e9,) * 3); hi = Vector((-1e9,) * 3)
    for o in objs:
        for w in world_verts(o):
            lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
    return lo, hi


# --- female references
fp_lo, fp_hi = box(load("3d-vh-f-pelvis.glb").values())
skin = list(load("3d-vh-f-skin.glb").values())[0]
sv = world_verts(skin)
f_feet = min(w.z for w in sv); f_top = max(w.z for w in sv)
K = MALE_HEIGHT / (f_top - f_feet)
z_f = 1.18 / K + f_feet  # female height that maps to z = 1.18
f_front = min(w.y for w in sv if abs(w.z - z_f) < 0.01 and abs(w.x) < 0.06)
DY = MALE_FRONT_AT_1_18 - K * f_front
print(f"female height {f_top - f_feet:.3f} m, K {K:.4f}, front {f_front:.4f}, DY {DY:.4f}")
print("female pelvis", tuple(round(x, 3) for x in fp_lo), tuple(round(x, 3) for x in fp_hi))

m_lo, m_hi = Vector(MALE_PELVIS[0]), Vector(MALE_PELVIS[1])


def to_male(w, how):
    if how == "chest":
        y = w.y * K + DY
        if y < CHEST_WALL_Y:
            y = CHEST_WALL_Y + (y - CHEST_WALL_Y) * STANDING
        return Vector((w.x * K, y, (w.z - f_feet) * K))
    t = Vector(((w[i] - fp_lo[i]) / (fp_hi[i] - fp_lo[i]) for i in range(3)))
    return Vector((m_lo[i] + t[i] * (m_hi[i] - m_lo[i]) for i in range(3)))


out = {}
for name, (layer, f, parts, budget, how, mirror) in S.items():
    objs = load(f)
    use = [objs[p] for p in parts] if parts else list(objs.values())
    bpy.ops.object.select_all(action="DESELECT")
    for o in use:
        o.select_set(True)
    bpy.context.view_layer.objects.active = use[0]
    if len(use) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # weld seams, triangulate, then decimate to budget
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0002)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(o.data); bm.free()
    tris = len(o.data.polygons)
    target = int(budget * CAP)
    for _ in range(5):  # one collapse pass can stop short on meshes with many seams
        n = len(o.data.polygons)
        if n <= target * 1.1: break
        mod = o.modifiers.new("dec", "DECIMATE"); mod.ratio = target / n
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    v = [list(to_male(x.co, how)) for x in bm.verts]
    bm.verts.index_update()
    fcs = [[x.index for x in fc.verts] for fc in bm.faces]
    bm.free()
    xs = [p[0] for p in v]; ys = [p[1] for p in v]; zs = [p[2] for p in v]
    print(f"{name}: {tris} -> {len(fcs)} tris; x {min(xs):.3f}..{max(xs):.3f} y {min(ys):.3f}..{max(ys):.3f} z {min(zs):.3f}..{max(zs):.3f}")
    out[name] = {"layer": layer, "mirror": mirror, "v": v, "f": fcs}

json.dump(out, open(OUT, "w"))
print("wrote", OUT)
