# Export the WHOLE body from Z-Anatomy into a compact, layered format.
# Only right-side (.r) and midline objects are exported; the browser mirrors .r to make the left side.
# Run: blender -b Startup.blend --python export_body.py -- OUTDIR
#
# OUTDIR/body.json   manifest (bbox, structures with layer, region, group chain, nerve supply, parts)
# OUTDIR/mesh.dat    gzip delta16: per mesh part, positions then indices (unpacked again by pack.mjs)
# OUTDIR/tube.dat    gzip delta16: per curve, points + radius
# OUTDIR/defs.json   short definitions (Wikipedia via Z-Anatomy)
import bpy, bmesh, json, sys, re, gzip, struct, os
from mathutils import Vector
from mathutils.geometry import interpolate_bezier
from collections import Counter

OUT = sys.argv[sys.argv.index("--") + 1]
os.makedirs(OUT, exist_ok=True)

TOPS = {"1: Skeletal system": "bone", "4: Muscular system": "muscle", "5: Cardiovascular system": "vessel",
        "7: Nervous system & Sense organs": "nerve", "8: Visceral systems": "organ", "9: Regions of human body": "skin"}
SKIP = re.compile(r"bursa|tendon sheath|synovial sheath|fibrous sheath|fascia|septum|aponeurosis|retinaculum|"
                  r"transverse metacarpal ligament|perionyx|\bline\b|plane", re.I)
LABEL = re.compile(r"\.(j|i|s|t|g|e[lr]?|o[lr]?)$")
ORGAN_IN_NERVOUS = re.compile(r"brain|cerebr|cerebell|pons|medulla|mesencephal|thalam|hypothal|ventricle|eyeball|"
                              r"\beye\b|lens|retina|cochlea|spinal cord|hippocamp|amygdal|nucleus|gyrus|lobe|cortex|"
                              r"pituitary|pineal|corpus callosum|ear|tympanic|ossicle|malleus|incus|stapes|labyrinth", re.I)

top_of = {}
def mark(col, top):
    for o in col.objects:
        top_of.setdefault(o.name, top)
    for c in col.children:
        mark(c, top)
for c in bpy.context.scene.collection.children:
    mark(c, c.name)

def chain(o):
    out, p = [], o.parent
    while p:
        out.append(re.sub(r"\.(g|r|l)$", "", p.name))
        p = p.parent
    return out

REGIONS = [("upper_limb", r"upper limb|pectoral girdle|brachial plexus|axill|hand|arm|forearm|shoulder|carp\w*|metacarp\w*|cubital|brachi\w*|antebrachi\w*|radial|ulnar|median nerve|palmar|scapul\w*|humer\w*|deltoid|clavic\w*|thenar|hypothenar|rotator"),
           ("lower_limb", r"lower limb|pelvic girdle|thigh|leg|foot|knee|femor\w*|femur|tibi\w*|fibul\w*|crural|plantar|tars\w*|metatars\w*|glute\w*|popliteal|sciatic|saphenous|hip|ankle|calcane\w*|patell\w*|hallucis|obturator"),
           ("head_neck", r"skull|crani\w*|cerebr\w*|cerebell\w*|brain|face|facial|orbit\w*|nasal|nose|oral cavity|mouth|tongue|lingual|laryn\w*|pharyn\w*|thyroid|cervical|mandib\w*|maxill\w*|temporal|occipital|frontal|parietal|eye\w*|ear|auditory|teeth|tooth|dental|hyoid|carotid|jugular|parotid|vertebral artery|dural|capitis|colli|cervicis|oculi|ocular|extraocular|pons|midbrain|medulla oblongata|telencephal\w*|diencephal\w*|epicran\w*|palat\w*|tonsil|masset\w*|labii|buccal|mental|zygom\w*|sphenoid|ethmoid|vomer|lacrimal|scalp"),
           ("thorax", r"thora\w*|chest|heart|lung|pulmonar\w*|rib|ribs|costal|sternum|stern\w*|intercostal|mediastin\w*|arch of aorta|bronch\w*|trachea|breast|mammary|inframammary|pericard\w*|cardiac|coronary|azygos|oesophag\w*|esophag\w*|diaphragm|pectoral region|thoracic"),
           ("abdomen_pelvis", r"abdom\w*|pelvi\w*|lumbar|stomach|gastr\w*|liver|hepat\w*|gall\w*|pancrea\w*|spleen|splen\w*|kidney|renal|ureter|bladder|uter\w*|ovar\w*|prostat\w*|rectum|rectal|rectus abdominis|colon|colic|intestin\w*|duoden\w*|jejun\w*|ile\w*|caec\w*|cec\w*|append\w*|sacr\w*|coccy\w*|inguinal|perine\w*|mesenter\w*|iliac|portal|adrenal|suprarenal|testi\w*|scrot\w*|penis|penile|vagin\w*|anal|anus|umbilic\w*|epigastr\w*|hypogastr\w*|pubic|pubis|ilium|ischi\w*")]
REGION_RX = [(k, re.compile(r"\b(?:" + rx + r")\b", re.I)) for k, rx in REGIONS]

def region_of(name, path, ctr):
    # the structure's own name decides first, then its parents (nearest first)
    for text in [name] + path.split(" / "):
        for key, rx in REGION_RX:
            if rx.search(text):
                return key
    if ctr.z > 1.45:
        return "head_neck"
    if abs(ctr.x) > 0.17 and ctr.z > 0.75:
        return "upper_limb"
    if ctr.z < 0.85:
        return "lower_limb"
    return "thorax" if ctr.z > 1.15 else "abdomen_pelvis"

# innervation: collections named "... nerve" containing the muscle
innerv = {}
for c in bpy.data.collections:
    if re.search(r"nerve( \(\w+\))?$", c.name):
        for o in c.all_objects:
            if o.type == "MESH":
                innerv.setdefault(re.sub(r"\.(r|l)$", "", o.name), set()).add(c.name)

sel = []
seen_names = set()
for o in bpy.data.objects:
    if o.type not in ("MESH", "CURVE"):
        continue
    top = top_of.get(o.name)
    if top not in TOPS or LABEL.search(o.name):
        continue
    if o.name.endswith(".l"):
        continue  # mirrored in the browser from .r
    side = "r" if o.name.endswith(".r") else "m"
    name = re.sub(r"\.r$", "", o.name)
    if SKIP.search(name) or name.startswith("("):  # "(...)" marks variants / inconstant parts
        continue
    layer = TOPS[top]
    if layer == "vessel":
        if re.search(r"\bheart\b|atrium|ventricle|valve|auricle", name, re.I):
            layer = "organ"
        else:
            layer = "vein" if re.search(r"vein|venous|sinus", name, re.I) else "artery"
    if layer == "nerve" and o.type == "MESH":
        layer = "brain"  # brain, spinal cord, eye, ear: meshes; peripheral nerves are curves
    pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
    ctr = sum(pts, Vector()) / 8
    path = " / ".join(chain(o) + [c.name for c in o.users_collection])
    sel.append((o, name, layer, side, region_of(name, path, ctr)))

print("SELECTED", len(sel), Counter(x[2] for x in sel))
dg = bpy.context.evaluated_depsgraph_get()
CAP = {"bone": 700, "muscle": 450, "organ": 900, "brain": 700, "skin": 250, "artery": 400, "vein": 400, "nerve": 400}

meshes, tubes = [], []
for n_done, (o, name, layer, side, region) in enumerate(sel):
    mw = o.matrix_world
    if o.type == "MESH":
        try:
            ev = o.evaluated_get(dg)
            me = ev.to_mesh()
        except Exception:
            continue
        bm = bmesh.new()
        bm.from_mesh(me)
        ev.to_mesh_clear()
        if not bm.faces:
            bm.free()
            continue
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        cap = CAP[layer]
        if len(bm.verts) > cap * 1.3:
            # collapse-decimate via a temporary object
            tmp = bpy.data.meshes.new("tmp")
            bm.to_mesh(tmp)
            bm.free()
            tob = bpy.data.objects.new("tmpob", tmp)
            bpy.context.scene.collection.objects.link(tob)
            mod = tob.modifiers.new("dec", "DECIMATE")
            mod.ratio = cap / len(tmp.vertices)
            dg.update()
            tev = tob.evaluated_get(dg)
            me2 = tev.to_mesh()
            bm = bmesh.new()
            bm.from_mesh(me2)
            bmesh.ops.triangulate(bm, faces=bm.faces[:])
            tev.to_mesh_clear()
            bpy.data.objects.remove(tob)
            bpy.data.meshes.remove(tmp)
        bm.verts.ensure_lookup_table()
        verts = [tuple(mw @ v.co) for v in bm.verts]
        idx = [v.index for f in bm.faces for v in f.verts]
        bm.free()
        if len(idx) >= 3 and len(verts) < 65536:
            meshes.append({"o": o, "name": name, "layer": layer, "side": side, "region": region, "v": verts, "i": idx})
    else:
        c = o.data
        sc = mw.to_scale()
        s = (abs(sc.x) + abs(sc.y) + abs(sc.z)) / 3
        base = c.bevel_depth
        if c.bevel_object is not None:
            d = c.bevel_object.dimensions
            base = max(d.x, d.y) / 2
        if base <= 0:
            base = 0.0005
        for sp in c.splines:
            pts, rad = [], []
            if sp.type == "BEZIER" and len(sp.bezier_points) >= 2:
                bp = sp.bezier_points
                res = max(2, min(c.resolution_u, 4))
                segs = list(zip(bp[:-1], bp[1:]))
                if sp.use_cyclic_u:
                    segs.append((bp[-1], bp[0]))
                for k, (a, b) in enumerate(segs):
                    seg = interpolate_bezier(a.co, a.handle_right, b.handle_left, b.co, res + 1)
                    for j, p in enumerate(seg):
                        if k > 0 and j == 0:
                            continue
                        t = j / res
                        pts.append(tuple(mw @ p))
                        rad.append((a.radius * (1 - t) + b.radius * t) * base * s)
            elif len(sp.points) >= 2:
                for p in sp.points:
                    pts.append(tuple(mw @ Vector(p.co[:3])))
                    rad.append(p.radius * base * s)
            if len(pts) >= 2:
                tubes.append({"o": o, "name": name, "layer": layer, "side": side, "region": region, "p": pts, "r": rad})
    if n_done % 500 == 0:
        print("progress", n_done, len(sel), flush=True)

# bbox (right + midline); the left side is the mirror in X
allp = [v for m in meshes for v in m["v"]] + [p for t in tubes for p in t["p"]]
lo = [min(p[i] for p in allp) for i in range(3)]
hi = [max(p[i] for p in allp) for i in range(3)]
span = [max(1e-6, hi[i] - lo[i]) for i in range(3)]
def q(p):
    return [max(0, min(65535, round((p[i] - lo[i]) / span[i] * 65535))) for i in range(3)]

structs, ids = [], {}
def sid(name, layer, side, region, o):
    key = (name, layer)
    if key not in ids:
        ids[key] = len(structs)
        st = {"id": len(structs), "name": name, "layer": layer, "region": region, "mirror": side == "r",
              "group": chain(o)[:4], "parts": []}
        if name in innerv:
            st["nerves"] = sorted(innerv[name])
        structs.append(st)
    return ids[key]

mbuf = bytearray()
for m in meshes:
    k = sid(m["name"], m["layer"], m["side"], m["region"], m["o"])
    voff = len(mbuf)
    prev = [0, 0, 0]
    for p in m["v"]:
        qq = q(p)
        mbuf += struct.pack("<3H", *[(qq[i] - prev[i]) & 0xFFFF for i in range(3)])
        prev = qq
    while len(mbuf) % 4:
        mbuf += b"\0"
    ioff = len(mbuf)
    pi = 0
    for i in m["i"]:
        mbuf += struct.pack("<H", (i - pi) & 0xFFFF)
        pi = i
    while len(mbuf) % 4:
        mbuf += b"\0"
    structs[k]["parts"].append({"kind": "mesh", "v": [voff, len(m["v"])], "i": [ioff, len(m["i"])]})

tbuf = bytearray()
for t in tubes:
    k = sid(t["name"], t["layer"], t["side"], t["region"], t["o"])
    off = len(tbuf)
    prev = [0, 0, 0]
    for p, r in zip(t["p"], t["r"]):
        qq = q(p)
        tbuf += struct.pack("<4H", *[(qq[i] - prev[i]) & 0xFFFF for i in range(3)], max(1, min(65535, round(r * 100000))))
        prev = qq
    structs[k]["parts"].append({"kind": "tube", "p": [off, len(t["p"])]})

# definitions
defs = {}
for st in structs:
    for cand in [st["name"]] + st["group"][:2]:
        tx = bpy.data.texts.get(cand)
        if not tx:
            continue
        raw = tx.as_string()
        url = (re.findall(r"https?://\S*wikipedia\.org/\S+", raw) or [""])[-1]
        paras = [p.strip() for p in raw.split("==")[0].split("\n") if p.strip()]
        if paras and paras[0].isupper():
            paras = paras[1:]
        out_t = ""
        for se in re.split(r"(?<=[.!?])\s+", " ".join(paras)):
            if len(out_t) + len(se) > 420 and out_t:
                break
            out_t += (" " if out_t else "") + se
        if out_t:
            defs[st["id"]] = {"t": out_t, "u": url, "of": cand if cand != st["name"] else None}
            break

open(os.path.join(OUT, "mesh.dat"), "wb").write(gzip.compress(bytes(mbuf), 6))
open(os.path.join(OUT, "tube.dat"), "wb").write(gzip.compress(bytes(tbuf), 9))
json.dump(defs, open(os.path.join(OUT, "defs.json"), "w"), separators=(",", ":"), ensure_ascii=False)
json.dump({"source": "Z-Anatomy (CC BY-SA 4.0), derived from BodyParts3D (DBCLS, CC BY 4.0)", "region": "whole body",
           "units": "m", "enc": "delta16", "lo": lo, "span": span, "structures": structs},
          open(os.path.join(OUT, "body.json"), "w"), separators=(",", ":"))
print("EXPORT", dict(Counter(s["layer"] for s in structs)), "regions", dict(Counter(s["region"] for s in structs)),
      "mesh verts", sum(len(m["v"]) for m in meshes), "tris", sum(len(m["i"]) for m in meshes) // 3,
      "tube pts", sum(len(t["p"]) for t in tubes), "defs", len(defs))
